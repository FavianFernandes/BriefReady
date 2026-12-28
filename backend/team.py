"""Project membership, discussion threads and private, download-only attachments."""

from uuid import UUID, uuid4
from pathlib import PurePath
from urllib.parse import quote, unquote
import re, secrets
from typing import Literal
from threading import BoundedSemaphore
from fastapi import APIRouter, Depends, HTTPException, Response, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import Field, ConfigDict
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
import activity
from portal import (
    db_transaction,
    get_project_row,
    require_owner,
    require_edit,
    require_revision,
    require_token,
    RevisionRequest,
    StrictModel,
    token_hash,
    record_activity,
)
from collaboration import save

router = APIRouter(tags=["Team workspace"])
base = "/api/projects/{project_id}"
auth = Depends(require_token)
hasher = PasswordHasher(memory_cost=32768, time_cost=3, parallelism=1)
dummy = hasher.hash(secrets.token_urlsafe())
slots = BoundedSemaphore(2)


class Login(StrictModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)
    username: str = Field(pattern=r"^[A-Za-z0-9._-]{3,48}$")
    password: str = Field(min_length=12, max_length=128)


@router.post("/api/accounts/{operation}")
def login(operation: Literal["login", "register"], data: Login):
    if len(data.password.strip()) < 12:
        raise HTTPException(422, "Use at least 12 characters excluding outer spaces.")
    username = data.username.lower()
    if not slots.acquire(False):
        raise HTTPException(429, "Try again shortly.")
    try:
        with db_transaction() as conn:
            if operation == "register":
                account = conn.execute(
                    """INSERT INTO br_workspace.accounts VALUES(%s,%s,%s)
                    ON CONFLICT DO NOTHING RETURNING id""",
                    (uuid4(), username, hasher.hash(data.password)),
                ).fetchone()
                if not account:
                    raise HTTPException(409, "Choose another username.")
            else:
                account = conn.execute(
                    "SELECT * FROM br_workspace.accounts WHERE username=%s", (username,)
                ).fetchone()
                try:
                    hasher.verify(
                        account["password_hash"] if account else dummy, data.password
                    )
                except VerificationError:
                    raise HTTPException(401, "Invalid username or password.") from None
                if not account:
                    raise HTTPException(401, "Invalid username or password.")
            token = secrets.token_urlsafe(32)
            conn.execute("DELETE FROM br_workspace.sessions WHERE expires<=now()")
            conn.execute(
                "INSERT INTO br_workspace.sessions VALUES(%s,%s,now()+interval '12 hours')",
                (token_hash(token), account["id"]),
            )
            return dict(token=token, username=username)
    finally:
        slots.release()


@router.delete("/api/accounts/session")
def logout(token: str = auth):
    with db_transaction() as conn:
        conn.execute(
            "DELETE FROM br_workspace.sessions WHERE digest=%s", (token_hash(token),)
        )
        return {"signed_out": True}


def account_id(conn, token):
    row = conn.execute(
        "SELECT account_id FROM br_workspace.sessions WHERE digest=%s AND expires>now() FOR SHARE",
        (token_hash(token),),
    ).fetchone()
    if not row:
        raise HTTPException(401, "Please sign in again.")
    return row["account_id"]


@router.get("/api/accounts/projects")
def projects(token: str = auth):
    with db_transaction() as conn:
        return conn.execute(
            """SELECT p.id,p.revision,p.content->>'title' AS title,p.locked,p.updated_at
            FROM br_workspace.bookmarks b JOIN briefready_projects p ON p.id=b.project_id
            AND p.owner_token_hash=b.owner_digest WHERE b.account_id=%s ORDER BY p.updated_at DESC""",
            (account_id(conn, token),),
        ).fetchall()


class Bookmark(StrictModel):
    owner_token: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


@router.put("/api/accounts/projects/{project_id}")
def link_project(project_id: UUID, data: Bookmark, token: str = auth):
    with db_transaction() as conn:
        aid = account_id(conn, token)
        row, role = get_project_row(conn, project_id, data.owner_token, True)
        require_owner(role)
        if not secrets.compare_digest(
            row["owner_token_hash"], token_hash(data.owner_token)
        ):
            raise HTTPException(403, "Use the original developer link.")
        if conn.execute(
            "INSERT INTO br_workspace.bookmarks VALUES(%s,%s,%s) ON CONFLICT DO NOTHING RETURNING project_id",
            (aid, project_id, row["owner_token_hash"]),
        ).fetchone():
            record_activity(
                conn, project_id, role, "project_linked_to_account", row["revision"]
            )
        return {"linked": True}


@router.delete("/api/accounts/projects/{project_id}")
def unlink_project(project_id: UUID, token: str = auth):
    with db_transaction() as conn:
        conn.execute(
            "DELETE FROM br_workspace.bookmarks WHERE project_id=%s AND account_id=%s",
            (project_id, account_id(conn, token)),
        )
        return {"unlinked": True}


class Signer(RevisionRequest):
    required: bool


@router.post(base + "/links/{link_id}/signer")
def signer(project_id: UUID, link_id: UUID, data: Signer, token: str = auth):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        require_owner(role)
        require_edit(row, role)
        require_revision(row, data.expected_revision)
        link = conn.execute(
            """UPDATE br_workspace.links SET required=%s WHERE project_id=%s
          AND id=%s AND kind='client' AND required<>%s AND
          (NOT %s OR (expires_at>now() AND revoked_at IS NULL)) RETURNING label""",
            (data.required, project_id, link_id, data.required, data.required),
        ).fetchone()
        if not link:
            raise HTTPException(409, "Check the link's status and refresh.")
        return save(
            conn,
            project_id,
            role,
            row["content"],
            "signers_changed",
            [link["label"], "Required" if data.required else "Optional"],
        )


class Message(RevisionRequest):
    requirement: str = Field(default="", max_length=100)
    message: str = Field(min_length=1, max_length=2000)
    parent: int | None = Field(default=None, gt=0, lt=2**63)
    change: bool = False


@router.get(base + "/discussion")
def discussion(project_id: UUID, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return conn.execute(
            "SELECT * FROM br_workspace.discussion WHERE project_id=%s ORDER BY id",
            (project_id,),
        ).fetchall()


@router.post(base + "/discussion", status_code=201)
def comment(project_id: UUID, data: Message, token: str = auth):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        require_revision(row, data.expected_revision)
        if not data.message.strip():
            raise HTTPException(422, "Write a message first.")
        rid = data.requirement
        if data.parent:
            parent = conn.execute(
                "SELECT requirement FROM br_workspace.discussion WHERE project_id=%s AND id=%s AND parent IS NULL",
                (project_id, data.parent),
            ).fetchone()
            if not parent or data.change:
                raise HTTPException(422, "Choose a thread in this project.")
            rid = parent["requirement"]
        elif rid and rid not in {
            r["id"] for r in row["content"]["report"]["requirements"]
        }:
            raise HTTPException(422, "Unknown requirement.")
        if (
            conn.execute(
                "SELECT count(*) AS n FROM br_workspace.discussion WHERE project_id=%s",
                (project_id,),
            ).fetchone()["n"]
            >= 1000
        ):
            raise HTTPException(409, "Discussion limit reached.")
        rev = row["revision"]
        item = conn.execute(
            """INSERT INTO br_workspace.discussion(project_id,revision,requirement,role,person,message,parent,status)
            VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING *""",
            (
                project_id,
                rev,
                rid,
                role,
                activity.display(role),
                data.message.strip(),
                data.parent,
                "open" if data.change else None,
            ),
        ).fetchone()
        record_activity(
            conn,
            project_id,
            role,
            "change_requested" if data.change else "commented",
            rev,
            [rid or "Project", data.message[:120]],
        )
        return item


class Resolution(RevisionRequest):
    outcome: Literal["addressed", "declined"]
    reason: str = Field(min_length=1, max_length=1000)


@router.post(base + "/discussion/{message_id}/resolve")
def resolve(project_id: UUID, message_id: int, data: Resolution, token: str = auth):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        require_owner(role)
        require_revision(row, data.expected_revision)
        if not data.reason.strip():
            raise HTTPException(422, "Explain the resolution.")
        item = conn.execute(
            """UPDATE br_workspace.discussion SET status=%s,resolution=%s WHERE project_id=%s AND id=%s
             AND status='open' AND (%s='declined' OR (revision<%s AND NOT %s)) RETURNING *""",
            (
                data.outcome,
                data.reason,
                project_id,
                message_id,
                data.outcome,
                row["revision"],
                row["locked"],
            ),
        ).fetchone()
        if not item:
            raise HTTPException(
                409, "Refresh, or save the revised scope before marking it addressed."
            )
        record_activity(
            conn,
            project_id,
            role,
            "change_" + data.outcome,
            row["revision"],
            [str(message_id), data.reason[:120]],
        )
        return item


@router.get(base + "/documents")
def documents(project_id: UUID, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return conn.execute(
            """SELECT id,filename,role,created_at,octet_length(data) AS size FROM br_workspace.documents
           WHERE project_id=%s ORDER BY created_at DESC""",
            (project_id,),
        ).fetchall()


def store(pid, token, revision, name, data=None):
    with db_transaction() as conn:
        row, role = get_project_row(conn, pid, token, True)
        require_edit(row, role)
        require_revision(row, revision)
        if data is None:
            return
        if (
            conn.execute(
                "SELECT count(*) n FROM br_workspace.documents WHERE project_id=%s",
                (pid,),
            ).fetchone()["n"]
            >= 10
        ):
            raise HTTPException(
                409, "Remove a file before adding more. Limit 10 files."
            )
        item = conn.execute(
            "INSERT INTO br_workspace.documents(id,project_id,filename,data,role) VALUES(%s,%s,%s,%s,%s) RETURNING id,filename",
            (uuid4(), pid, name, data, role),
        ).fetchone()
        record_activity(conn, pid, role, "document_added", revision, [name])
        return item


@router.post(base + "/documents", status_code=201)
async def upload(
    project_id: UUID, request: Request, expected_revision: int, token: str = auth
):
    filename = unquote(request.headers.get("X-File-Name", ""))
    name = PurePath(filename.replace("\\", "/")).name
    if not re.fullmatch(
        r"[\w .()_-]{1,100}\.(?:pdf|txt|csv|docx|xlsx|png|jpe?g)", name, re.I
    ):
        raise HTTPException(422, "Use a simple filename with a supported extension.")
    await run_in_threadpool(store, project_id, token, expected_revision, name)
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 5 * 1024**2:
            raise HTTPException(413, "Maximum 5 MiB.")
        data.extend(chunk)
    if not data:
        raise HTTPException(422, "Empty document.")
    return await run_in_threadpool(
        store, project_id, token, expected_revision, name, bytes(data)
    )


@router.get(base + "/documents/{doc_id}")
def download(project_id: UUID, doc_id: UUID, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        doc = conn.execute(
            "SELECT data,filename FROM br_workspace.documents WHERE project_id=%s AND id=%s",
            (project_id, doc_id),
        ).fetchone()
        if not doc:
            raise HTTPException(404, "Unknown document.")
        return Response(
            bytes(doc["data"]),
            media_type="application/octet-stream",
            headers={
                "Content-Disposition": "attachment; filename*=UTF-8''"
                + quote(doc["filename"]),
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "sandbox",
            },
        )


@router.delete(base + "/documents/{doc_id}")
def remove(project_id: UUID, doc_id: UUID, data: RevisionRequest, token: str = auth):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        require_owner(role)
        require_revision(row, data.expected_revision)
        require_edit(row, role)
        doc = conn.execute(
            "DELETE FROM br_workspace.documents WHERE project_id=%s AND id=%s RETURNING filename",
            (project_id, doc_id),
        ).fetchone()
        if not doc:
            raise HTTPException(404, "Unknown document.")
        record_activity(
            conn,
            project_id,
            role,
            "document_removed",
            row["revision"],
            [doc["filename"]],
        )
        return {"removed": True}


class Concept(StrictModel):
    mood: Literal["minimal", "playful", "editorial", "bold"]
    industry: Literal["shop", "restaurant", "portfolio", "services", "software"]


@router.post(base + "/design")
def design(project_id: UUID, data: Concept, token: str = auth):
    """The provider sees two fixed-vocabulary design choices only."""
    import json
    from ai_client import get_client, get_model
    from groq import APIError

    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token)
        require_edit(row, role)
    try:
        reply = get_client().chat.completions.create(
            model=get_model(),
            messages=[
                {
                    "role": "system",
                    "content": "Return a JSON object with keys headline (up to 48 characters), action (up to 20 characters), accent (hex #RRGGBB colour) and font (serif or sans). Design a fictional homepage without real names.",
                },
                {"role": "user", "content": data.mood + " " + data.industry},
            ],
            response_format={"type": "json_object"},
            max_completion_tokens=1200,
        )
        result = json.loads(reply.choices[0].message.content)
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", result["accent"]) or result[
            "font"
        ] not in ("sans", "serif"):
            raise ValueError()
        return dict(
            headline=str(result["headline"])[:48],
            action=str(result["action"])[:20],
            font=result["font"],
            accent=result["accent"],
        )
    except (RuntimeError, APIError, IndexError, KeyError, ValueError, TypeError):
        raise HTTPException(
            503, "AI concept unavailable. You can use the local preview."
        ) from None
