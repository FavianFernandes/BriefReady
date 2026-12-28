"""Saved project workspaces, client access and revision-based approval."""
import activity
import hashlib
import re
import secrets
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.types.json import Jsonb
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from interactive import Control, validate_controls
from database import connect_db
from schemas import AnalyzeResponse

router = APIRouter(prefix="/api/projects", tags=["Client portal"])
bearer = HTTPBearer(auto_error=False)


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Poll(StrictModel):
    id: str = Field(min_length=1, max_length=100)
    question: str = Field(min_length=1, max_length=500)
    options: list[str] = Field(min_length=2, max_length=10)
    selected_option: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def valid_options(self):
        if any(not x.strip() or len(x) > 200 for x in self.options):
            raise ValueError("Poll options must contain 1-200 characters.")
        if len(set(self.options)) != len(self.options):
            raise ValueError("Poll options must be distinct.")
        if self.selected_option is not None and self.selected_option not in self.options:
            raise ValueError("Selected option must be one of the poll options.")
        return self


class Reference(StrictModel):
    id: str = Field(min_length=1, max_length=100)
    kind: Literal["website", "image", "color", "font"]
    label: str = Field(min_length=1, max_length=160)
    value: str = Field(min_length=1, max_length=2000)

    @model_validator(mode="after")
    def valid_value(self):
        if self.kind == "image" and re.fullmatch(r"asset:[0-9a-f]{32}", self.value):
            return self
        if self.kind in ("website", "image"):
            try:
                parsed = urlsplit(self.value)
                valid = (parsed.scheme in ("http", "https") and parsed.hostname
                         and parsed.username is None and parsed.password is None
                         and not any(ch.isspace() for ch in self.value))
            except ValueError:
                valid = False
            if not valid:
                raise ValueError("Use an HTTP or HTTPS reference URL without credentials.")
        if self.kind == "color" and not re.fullmatch(r"#[0-9a-fA-F]{6}", self.value):
            raise ValueError("Use a color in #RRGGBB format.")
        if self.kind == "font" and len(self.value) > 160:
            raise ValueError("Font name is too long.")
        return self


def unique_ids(items, group):
    ids = [i.id for i in items]
    if len(ids) != len(set(ids)) or any(not i.strip() or len(i) > 100 or i in ("__proto__","prototype","constructor") for i in ids):
        raise ValueError(f"{group} must have distinct, nonempty IDs.")

 
class Execution(StrictModel):
    criteria: dict[str, str] = Field(default_factory=dict, max_length=200)
    deferred: dict[str, str] = Field(default_factory=dict, max_length=200)
    dependencies: dict[str, list[str]] = Field(default_factory=dict, max_length=200)

    @model_validator(mode="after")
    def check(self):
        for items in (self.criteria,self.deferred):
            if any(not v.strip() or len(v)>1200 for v in items.values()):
                raise ValueError("Use 1 to 1200 characters per criterion or deferral reason.")
        if any(len(v)>30 or k in v or len(set(v))!=len(v) for k,v in self.dependencies.items()):
            raise ValueError("Use distinct dependencies, excluding the requirement itself.")
        return self


class ProjectContent(StrictModel):
    execution: Execution = Field(default_factory=Execution)
    title: str = Field(min_length=1, max_length=120)
    report: AnalyzeResponse
    controls: dict[str, Control] = Field(default_factory=dict, max_length=200)
    answers: dict[str, str] = Field(default_factory=dict, max_length=200)
    polls: list[Poll] = Field(default_factory=list, max_length=30)
    references: list[Reference] = Field(default_factory=list, max_length=50)

    @model_validator(mode="after")
    def validate_content(self):
        original = self.report.original_request
        if not original.strip() or len(original) > 12000:
            raise ValueError("Original request must contain 1-12000 characters.")
        for group, items in (
            ("Requirements", self.report.requirements),
            ("Checklist", self.report.checklist),
            ("Questions", self.report.questions),
            ("Polls", self.polls),
            ("References", self.references),
        ):
            if len(items) > 200:
                raise ValueError(f"Too many {group.lower()}.")
            unique_ids(items, group)
        if len(self.report.draft_brief) > 200:
            raise ValueError("Too many brief fields.")
        for item in self.report.requirements:
            # An explicit manual addition may have no quotation. Any quotation
            # shown as original source evidence must be a literal substring.
            if item.evidence is not None and (
                not item.evidence.strip() or item.evidence not in original
            ):
                raise ValueError("Source evidence must quote the original request exactly.")
        question_ids = {q.id for q in self.report.questions}
        if any(key not in question_ids or len(value) > 4000
               for key, value in self.answers.items()):
            raise ValueError("Answers must use existing question IDs, at most 4000 characters each.")
        validate_controls(self, question_ids)
        if "\\u0000" in self.model_dump_json():
            raise ValueError("Unsupported control character.")
        if len(self.model_dump_json().encode("utf-8")) > 180000:
            raise ValueError("Project content exceeds 180 KB.")
        return self


class ProjectCreate(StrictModel):
    content: ProjectContent
    edit_deadline: AwareDatetime | None = None
    client_expires_at: AwareDatetime | None = None


class RevisionRequest(StrictModel):
    expected_revision: int = Field(ge=1)


class AccessRequest(StrictModel):
    reason: str = Field(default="",max_length=1000)


class ProjectUpdate(RevisionRequest):
    session_id: UUID | None = None
    content: ProjectContent


class ReopenRequest(RevisionRequest):
    edit_deadline: AwareDatetime | None = None


class ProjectView(StrictModel):
    id: UUID
    role: Literal["developer", "client"]
    content: ProjectContent
    revision: int
    locked: bool
    developer_approved: bool
    client_approved: bool
    signed_by_me: bool = False
    edit_deadline: AwareDatetime | None
    editing_expired: bool
    access_requested: bool
    access_reason: str | None = None
    can_edit: bool
    created_at: AwareDatetime
    updated_at: AwareDatetime


class ProjectCreated(StrictModel):
    project: ProjectView
    owner_token: str
    client_token: str


class ActivityEvent(StrictModel):
    id: int
    actor: Literal["developer", "client"]
    action: str
    revision: int
    changes: list[str]
    delta: list[dict] = Field(default_factory=list)
    person: str | None = None
    author_id: str | None = None
    created_at: AwareDatetime


class ActivityPage(StrictModel):
    events: list[ActivityEvent]
    next_after: int
    has_more: bool


def now_utc():
    return datetime.now(timezone.utc)


def token_hash(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def require_token(credentials: HTTPAuthorizationCredentials | None = Depends(bearer)):
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(401, "An access token is required.", headers={"WWW-Authenticate": "Bearer"})
    token = credentials.credentials
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        raise HTTPException(401, "Invalid access token.")
    return token


def project_role(row, token):
    digest = token_hash(token)
    if secrets.compare_digest(row["owner_token_hash"], digest):
        return "developer"
    if secrets.compare_digest(row["client_token_hash"], digest):
        return "client"
    return None


@contextmanager
def db_transaction():
    """Commit completed actions, roll back rejected requests and hide DB secrets."""
    try:
        with connect_db() as conn:
            yield conn
    except (psycopg.Error, RuntimeError) as exc:
        print(f"[BriefReady portal] Database error: {type(exc).__name__}", flush=True)
        raise HTTPException(503, "Project storage is temporarily unavailable.") from None


def get_project_row(conn, project_id, token, for_update=False):
    # Hold a shared lock through reads so revocation and deletion serialize
    # against every authenticated operation, including images and history.
    sql = "SELECT * FROM briefready_projects WHERE id = %s"
    if for_update:
        sql += " FOR UPDATE"
    else:
        sql += " FOR SHARE"
    row = conn.execute(sql, (project_id,)).fetchone()
    role = None
    if row and project_role(row, token) == "developer":
        role = "developer"
    elif row:
        link = conn.execute(
            """SELECT id, EXISTS (SELECT 1 FROM br_workspace.signatures WHERE link_id=l.id
             AND revision=%s) AS signed FROM br_workspace.links l WHERE project_id=%s AND kind='client'
           AND token_hash=%s AND revoked_at IS NULL AND expires_at>clock_timestamp()""",
            (row["revision"],project_id,token_hash(token))).fetchone()
        if link:
            role = "client"
            row["link_id"] = link["id"]
            row["signed_by_me"]=link["signed"]
    if row and role is None and conn.execute("""SELECT 1 FROM br_workspace.sessions s
        JOIN br_workspace.bookmarks b ON b.account_id=s.account_id WHERE s.digest=%s AND s.expires>now()
        AND b.project_id=%s AND b.owner_digest=%s""",(token_hash(token),project_id,row["owner_token_hash"])).fetchone():
        role="developer"
    activity.actor.set(activity.reader(project_id,token))
    if role is None:
        # Same response for absent projects and wrong project tokens.
        raise HTTPException(404, "Project not found or access denied.")
    return row, role


def is_expired(row):
    return row["edit_deadline"] is not None and row["edit_deadline"] <= now_utc()


def can_edit(row, role):
    return not row["locked"] and (role == "developer" or not is_expired(row))


def require_edit(row, role):
    if not can_edit(row, role):
        raise HTTPException(423, "Project is locked or client editing access has expired.")


def require_revision(row, expected_revision):
    if expected_revision != row["revision"]:
        raise HTTPException(409, detail={
            "message": "The project has changed. Reload before editing.",
            "current_revision": row["revision"],
        })


def require_owner(role):
    if role != "developer":
        raise HTTPException(403, "Only the developer can perform this action.")


def validate_deadline(deadline):
    if deadline is not None and deadline <= now_utc():
        raise HTTPException(422, "Editing deadline must be in the future.")


def project_view(row, role):
    revision = row["revision"]
    return {
        "id": str(row["id"]),
        "role": role,
        "content": row["content"],
        "revision": revision,
        "locked": row["locked"],
        "developer_approved": row["developer_approved_revision"] == revision,
        "client_approved": row["client_approved_revision"] == revision,
        "signed_by_me": bool(row.get("signed_by_me")),
        "edit_deadline": row["edit_deadline"],
        "editing_expired": is_expired(row),
        "access_requested": row["access_requested"],
        "access_reason": row.get("access_reason"),
        "can_edit": can_edit(row, role),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def record_activity(conn, project_id, actor, action, revision, changes=()):
    activity.log(conn, project_id, actor, action, revision, changes)


def changed_sections(old, new):
    """Return human-readable changed field labels without duplicating private text."""
    changes = []
    if old["title"] != new["title"]:
        changes.append("Project title")
    labels = {
        "requirements": "Requirement",
        "checklist": "Checklist item",
        "questions": "Question",
    }
    for key, label in labels.items():
        before = {x["id"]: x for x in old["report"][key]}
        after = {x["id"]: x for x in new["report"][key]}
        for item_id in sorted(before.keys() | after.keys()):
            if before.get(item_id) != after.get(item_id):
                operation = "added" if item_id not in before else "removed" if item_id not in after else "updated"
                changes.append(f"{label} {item_id} {operation}")
    if old["report"]["draft_brief"] != new["report"]["draft_brief"]:
        changes.append("Draft brief updated")
    for key in sorted(old.get("controls", {}).keys() | new.get("controls", {}).keys()):
        if old.get("controls", {}).get(key) != new.get("controls", {}).get(key):
            changes.append(f"Input for {key} updated")
    for question_id in sorted(old["answers"].keys() | new["answers"].keys()):
        if old["answers"].get(question_id) != new["answers"].get(question_id):
            changes.append(f"Answer to {question_id} updated")
    for key, label in (("polls", "Poll"), ("references", "Reference")):
        before = {x["id"]: x for x in old[key]}
        after = {x["id"]: x for x in new[key]}
        for item_id in sorted(before.keys() | after.keys()):
            if before.get(item_id) != after.get(item_id):
                operation = "added" if item_id not in before else "removed" if item_id not in after else "updated"
                changes.append(f"{label} {item_id} {operation}")
    if old.get("execution") != new.get("execution"):
        changes.append("Execution criteria, deferrals or dependencies updated")
    # A change in list ordering is also a document change.
    return changes or ["Project content updated"]


@router.post("", status_code=201, response_model=ProjectCreated)
def create_project(data: ProjectCreate):
    if any(r.kind == "image" and r.value.startswith("asset:") for r in data.content.references):
        raise HTTPException(422, "Create the project before uploading private images.")
    validate_deadline(data.edit_deadline)
    validate_deadline(data.client_expires_at)
    project_id = uuid4()
    owner_token = secrets.token_urlsafe(32)
    client_token = secrets.token_urlsafe(32)
    content = data.content.model_dump(mode="json")
    activity.actor.set(activity.reader(project_id,owner_token))
    with db_transaction() as conn:
        row = conn.execute(
            """
            INSERT INTO briefready_projects
                (id, owner_token_hash, client_token_hash, content, edit_deadline)
            VALUES (%s, %s, %s, %s, %s)
            RETURNING *
            """,
            (project_id, token_hash(owner_token), token_hash(client_token),
             Jsonb(content), data.edit_deadline),
        ).fetchone()
        conn.execute("""INSERT INTO br_workspace.links
            (id,project_id,token_hash,kind,label,expires_at)
            VALUES(%s,%s,%s,'client','Original client',coalesce(%s,NOW()+interval '30 days'))""",
            (project_id,project_id,token_hash(client_token),data.client_expires_at))
        record_activity(conn, project_id, "developer", "project_created", 1)
        return {
            "project": project_view(row, "developer"),
            "owner_token": owner_token,
            "client_token": client_token,
        }


@router.get("/{project_id}", response_model=ProjectView)
def read_project(project_id: UUID, token: str = Depends(require_token)):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token)
        return project_view(row, role)


@router.put("/{project_id}", response_model=ProjectView)
def update_project(project_id: UUID, data: ProjectUpdate, token: str = Depends(require_token)):
    content = data.content.model_dump(mode="json")
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, for_update=True)
        require_revision(row, data.expected_revision)
        require_edit(row, role)
        if content["report"]["original_request"] != row["content"]["report"]["original_request"]:
            raise HTTPException(422, "The original project request cannot be replaced.")
        ids = {UUID(r.value[6:]) for r in data.content.references
               if r.kind == "image" and r.value.startswith("asset:")}
        if ids and conn.execute(
            "SELECT count(*) AS n FROM br_workspace.images WHERE project_id=%s AND id=ANY(%s)",
            (project_id, list(ids)),
        ).fetchone()["n"] != len(ids):
            raise HTTPException(422, "Unknown project image.")
        old = row["content"]
        controls = old.get("controls", {})
        if controls and "controls" not in data.content.model_fields_set:
            raise HTTPException(409, "Please update your app and reload before saving interactive questions.")
        before = ProjectContent.model_validate(old).model_dump(mode="json")
        if "execution" not in data.content.model_fields_set:
            content["execution"] = before["execution"]
        if role == "client":
            # A client may respond, vote and contribute new examples. Scope
            # definitions and existing references remain developer-controlled.
            def fixed(c):
                return (c["title"],c["report"],c["controls"],c["execution"],
                        [dict(p,selected_option=None) for p in c["polls"]])
            refs={r["id"]:r for r in content["references"]}
            if fixed(before)!=fixed(content) or any(refs.get(r["id"])!=r for r in before["references"]):
                raise HTTPException(403,"Clients can answer, vote and add new references only.")
        changed = [key for key in before["answers"].keys() | content["answers"].keys()
                   if before["answers"].get(key)!=content["answers"].get(key)]
        left,right = activity.fields(before),activity.fields(content)
        changed.extend(k for k in left.keys()|right.keys() if left.get(k)!=right.get(k))
        for key in list(changed):
            if key.startswith(("question:","control:")):
                changed.append(key.split(":",1)[1])
        activity.reserved(conn,row,role,data.session_id,changed)
        if content == before:
            return project_view(row, role)
        if role=="developer":
            from intelligence import invalidate_obsolete
            invalidate_obsolete(before,content)
        try:
            ProjectContent.model_validate(content)
        except ValueError:
            raise HTTPException(422,"Project exceeds size limit.") from None
        changes = changed_sections(row["content"], content)
        updated = conn.execute(
            """
            UPDATE briefready_projects
            SET content = %s, revision = revision + 1, updated_at = NOW(),
                developer_approved_revision = NULL, client_approved_revision = NULL
            WHERE id = %s
            RETURNING *
            """,
            (Jsonb(content), project_id),
        ).fetchone()
        record_activity(conn, project_id, role, "content_updated", updated["revision"], changes)
        return project_view(updated, role)


@router.get("/{project_id}/activity", response_model=ActivityPage)
def read_activity(project_id: UUID, after: int = Query(default=0, ge=0),
                  token: str = Depends(require_token)):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token)
        events = conn.execute(
            """
            SELECT id, actor, action, revision, changes, created_at, person, author_id, delta
            FROM briefready_activity WHERE project_id = %s AND id > %s
            ORDER BY id ASC LIMIT 101
            """,
            (project_id, after),
        ).fetchall()
        items = events[:100]
        return {
            "events": items,
            "next_after": items[-1]["id"] if items else after,
            "has_more": len(events) > 100,
        }


@router.post("/{project_id}/approve", response_model=ProjectView)
def approve_project(project_id: UUID, data: RevisionRequest, token: str = Depends(require_token)):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, for_update=True)
        require_revision(row, data.expected_revision)
        rev = row["revision"]
        developer = row["developer_approved_revision"]
        client = row["client_approved_revision"]
        if row["locked"] or (role == "developer" and developer == rev) or (role == "client" and client == rev):
            return project_view(row, role)
        require_edit(row, role)
        missing = [k for k,c in row["content"].get("controls", {}).items()
                   if c.get("required") and not row["content"]["answers"].get(k)]
        if missing:
            raise HTTPException(422, {"message":"Complete required answers before approval.", "questions":missing})
        from release import normalized, history
        from intelligence import assess
        checks=assess(row,normalized(row),history(conn,project_id))
        reasons=[b for b in checks["blockers"] if b["code"] not in ("approval","lock")]
        reasons.extend(activity.pending(conn,row))
        if reasons:
            raise HTTPException(409,{"message":"Resolve readiness blockers before approval.","blockers":reasons})
        if role == "developer":
            developer = rev
        else:
            required=activity.signers(conn,project_id,rev)
            if required:
                if not any(s["id"]==row["link_id"] for s in required):
                    raise HTTPException(403,"Only the selected representatives may sign.")
                signed=conn.execute("""INSERT INTO br_workspace.signatures(link_id,revision,person)
                    VALUES(%s,%s,%s) ON CONFLICT DO NOTHING RETURNING link_id""",
                    (row["link_id"],rev,activity.display(role))).fetchone()
                if not signed:
                    return project_view(row,role)
                if any(not s["signed_at"] and s["id"]!=row["link_id"] for s in required):
                    row["signed_by_me"]=True
                    record_activity(conn,project_id,role,"representative_signed",rev)
                    return project_view(row,role)
            client = rev
        locked = developer == rev and client == rev
        updated = conn.execute(
            """
            UPDATE briefready_projects
            SET developer_approved_revision = %s, client_approved_revision = %s,
                locked = %s, updated_at = NOW()
            WHERE id = %s
            RETURNING *
            """,
            (developer, client, locked, project_id),
        ).fetchone()
        record_activity(conn, project_id, role, "approved", rev)
        if role == "client" and required:
            updated["signed_by_me"] = True
        if locked:
            record_activity(conn, project_id, role, "project_locked", rev)
        return project_view(updated, role)


@router.post("/{project_id}/request-access", response_model=ProjectView)
def request_access(project_id: UUID, data: AccessRequest | None = None, token: str = Depends(require_token)):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, for_update=True)
        if role != "client":
            raise HTTPException(403, "Only the client can request editing access.")
        if can_edit(row, role):
            raise HTTPException(409, "Client editing access is already available.")
        if not row["access_requested"]:
            row = conn.execute(
                """
                UPDATE briefready_projects SET access_requested = TRUE, access_reason = %s, updated_at = NOW()
                WHERE id = %s RETURNING *
                """,
                (data.reason if data else None,project_id),
            ).fetchone()
            record_activity(conn, project_id, role, "access_requested", row["revision"])
        return project_view(row, role)


@router.post("/{project_id}/reopen", response_model=ProjectView)
def reopen_project(project_id: UUID, data: ReopenRequest, token: str = Depends(require_token)):
    validate_deadline(data.edit_deadline)
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, for_update=True)
        require_owner(role)
        require_revision(row, data.expected_revision)
        updated = conn.execute(
            """
            UPDATE briefready_projects
            SET locked = FALSE, access_requested = FALSE, access_reason = NULL, edit_deadline = %s,
                developer_approved_revision = NULL, client_approved_revision = NULL,
                revision = revision + 1, updated_at = NOW()
            WHERE id = %s
            RETURNING *
            """,
            (data.edit_deadline, project_id),
        ).fetchone()
        record_activity(conn, project_id, role, "access_granted", updated["revision"])
        return project_view(updated, role)
