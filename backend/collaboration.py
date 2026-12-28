"""Project-scoped media, revision history, presence and role inbox."""

from io import BytesIO
from urllib.parse import unquote
from uuid import UUID, uuid4, uuid5
from threading import BoundedSemaphore
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from PIL import Image, ImageOps
from pydantic import Field
from psycopg.types.json import Jsonb
from starlette.concurrency import run_in_threadpool
from access import referenced_images
from portal import (
    StrictModel,
    ProjectContent,
    ProjectView,
    RevisionRequest,
    require_token,
    require_revision,
    require_owner,
    require_edit,
    can_edit,
    project_view,
    db_transaction,
    get_project_row,
    record_activity,
    changed_sections,
)

import activity
router = APIRouter(prefix="/api/projects/{project_id}", tags=["Collaboration"])
auth = Depends(require_token)
limit = 4 * 1024**2
slots = BoundedSemaphore(2)



def prepare(data):
    try:
        with Image.open(BytesIO(data), formats=["JPEG", "PNG"]) as src:
            if src.width * src.height > 8000000 or getattr(src, "is_animated", False):
                raise HTTPException(422, "Use a still image up to 8 megapixels.")
            src.load()
            img = ImageOps.exif_transpose(src).convert("RGBA")
            img.thumbnail((1440, 1440), Image.Resampling.LANCZOS)
            img.info.clear()
            out = BytesIO()
            img.save(out, "WEBP", quality=85)
            if out.tell() > 1024**2:
                raise HTTPException(413, "Choose a smaller or simpler image.")
            return out.getvalue()
    except (
        Image.DecompressionBombError,
        OSError,
        ValueError,
        SyntaxError,
        OverflowError,
    ):
        raise HTTPException(422, "Use a valid PNG or JPEG image.") from None


def check_upload(project_id, token, rev):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token)
        require_edit(row, role)
        require_revision(row, rev)


def attach(project_id, token, rev, label, data):
    image = prepare(data)
    uid = uuid4()
    ref = dict(id="img_" + uid.hex, label=label, kind="image", value="asset:" + uid.hex)
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        require_edit(row, role)
        require_revision(row, rev)
        stats = conn.execute(
            """SELECT count(*) AS n, coalesce(sum(octet_length(data)),0) AS size
          FROM br_workspace.images WHERE project_id=%s""",
            (project_id,),
        ).fetchone()
        if stats["n"] >= 30 or stats["size"] + len(image) > 12 * 1024**2:
            raise HTTPException(413, "Project image archive full.")
        content = row["content"]
        content.setdefault("references", []).append(ref)
        try:
            content = ProjectContent.model_validate(content).model_dump(mode="json")
        except ValueError:
            raise HTTPException(
                422, "Check the label, reference count and project size."
            ) from None
        conn.execute(
            "INSERT INTO br_workspace.images VALUES (%s,%s,%s)",
            (project_id, uid, image),
        )
        return save(
            conn,
            project_id,
            role,
            content,
            "image_added",
            ["Reference " + ref["id"] + " added"],
        )


def save(conn, pid, role, content, action, changes):
    row = conn.execute(
        """UPDATE briefready_projects SET content=%s,revision=revision+1,
      developer_approved_revision=NULL,client_approved_revision=NULL,updated_at=NOW()
      WHERE id=%s RETURNING *""",
        (Jsonb(content), pid),
    ).fetchone()
    record_activity(conn, pid, role, action, row["revision"], changes)
    return project_view(row, role)


@router.post(
    "/images",
    response_model=ProjectView,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                k: {"schema": {"type": "string", "format": "binary"}}
                for k in ["image/jpeg", "image/png"]
            },
        }
    },
)
async def upload(
    project_id: UUID,
    request: Request,
    expected_revision: int = Query(ge=1),
    label: str = Query(default="Reference", min_length=1, max_length=160),
    token: str = auth,
):
    if request.headers.get("content-type") not in ("image/png", "image/jpeg"):
        raise HTTPException(415, "Send raw PNG or JPEG bytes.")
    if request.headers.get("x-image-label"):
        label=unquote(request.headers["x-image-label"])
    if not slots.acquire(False):
        raise HTTPException(429, "Try again shortly.")
    try:
        await run_in_threadpool(check_upload, project_id, token, expected_revision)
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > limit:
                raise HTTPException(413, "Maximum 4 MiB.")
            data.extend(chunk)
        return await run_in_threadpool(
            attach, project_id, token, expected_revision, label, data
        )
    finally:
        slots.release()


@router.get("/images/{image_id}", response_class=Response)
def fetch_image(project_id: UUID, image_id: UUID, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        item = conn.execute(
            "SELECT data FROM br_workspace.images WHERE project_id=%s AND id=%s",
            (project_id, image_id),
        ).fetchone()
        if not item:
            raise HTTPException(404, "Image unavailable.")
        return Response(
            bytes(item["data"]),
            media_type="image/webp",
            headers={"X-Content-Type-Options": "nosniff"},
        )


def snapshot(conn, pid, rev):
    item = conn.execute(
        "SELECT revision,content,locked,saved_at FROM br_workspace.versions WHERE project_id=%s AND revision=%s",
        (pid, rev),
    ).fetchone()
    if not item:
        raise HTTPException(404, "Revision unavailable.")
    return item


@router.get("/versions")
def versions(
    project_id: UUID,
    before: int = Query(2147483648, ge=1, le=2147483648),
    token: str = auth,
):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return conn.execute(
            """SELECT revision,locked,saved_at FROM br_workspace.versions
           WHERE project_id=%s AND revision<%s ORDER BY revision DESC LIMIT 30""",
            (project_id, before),
        ).fetchall()


@router.get("/versions/{revision}")
def version(project_id: UUID, revision: int, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return snapshot(conn, project_id, revision)


@router.post("/versions/{revision}/restore", response_model=ProjectView)
def restore(project_id: UUID, revision: int, data: RevisionRequest, token: str = auth):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        require_owner(role)
        require_edit(row, role)
        require_revision(row, data.expected_revision)
        old = snapshot(conn, project_id, revision)["content"]
        if (
            revision >= row["revision"]
            or old["report"]["original_request"]
            != row["content"]["report"]["original_request"]
        ):
            raise HTTPException(409, "Select an earlier compatible revision.")
        try:
            content = ProjectContent.model_validate(old).model_dump(mode="json")
        except ValueError:
            raise HTTPException(
                409, "This revision is available for review only."
            ) from None
        current=ProjectContent.model_validate(row["content"]).model_dump(mode="json")
        left,right=activity.fields(current),activity.fields(content)
        left.update(current["answers"])
        right.update(content["answers"])
        activity.reserved(conn,row,role,None,[k for k in left.keys()|right.keys() if left.get(k)!=right.get(k)])
        assets = referenced_images(content)
        if assets and conn.execute(
            "SELECT count(*) AS n FROM br_workspace.images WHERE project_id=%s AND id=ANY(%s)",
            (project_id, list(assets)),
        ).fetchone()["n"] != len(assets):
            raise HTTPException(409, "This revision uses a permanently erased image and is view-only.")
        return save(
            conn,
            project_id,
            role,
            content,
            "restored",
            [f"Restored revision {revision}"]
            + changed_sections(row["content"], content),
        )


class Visit(StrictModel):
    session_id: UUID
    name: str = Field(min_length=1, max_length=48)
    field: str | None = Field(None, min_length=1, max_length=140)


@router.post("/presence")
def heartbeat(project_id: UUID, data: Visit, response: Response, token: str = auth):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        conn.execute(
            "DELETE FROM br_workspace.presence WHERE project_id=%s AND seen < NOW()-interval '45 seconds'",
            (project_id,),
        )
        field=data.field if can_edit(row,role) else None
        keys={q["id"] for q in row["content"]["report"]["questions"]}
        keys.update(k for k in activity.fields(row["content"]) if role=="developer" or k.startswith("poll:"))
        if field and field not in keys:
            field=None
        # The project row lock serialises claims and content updates.
        if field and conn.execute("""SELECT 1 FROM br_workspace.presence p
            WHERE p.project_id=%s AND p.field=%s AND
            (p.session_id<>%s OR p.role<>%s OR p.link_id IS DISTINCT FROM %s)
            AND (p.role='developer' OR EXISTS (SELECT 1 FROM br_workspace.links l
               WHERE l.id=p.link_id AND l.revoked_at IS NULL AND l.expires_at>NOW()))""",
            (project_id,field,data.session_id,role,row.get("link_id"))).fetchone():
            field=None
        prev=conn.execute("SELECT name,field,link_id FROM br_workspace.presence WHERE project_id=%s AND role=%s AND session_id=%s",(project_id,role,data.session_id)).fetchone()
        if prev and prev["link_id"]!=row.get("link_id"):
            raise HTTPException(409,"Choose a new session.")
        if not prev or (prev["name"],prev["field"])!=(data.name,field):
            response.headers["X-Room-Changed"]="1"
        conn.execute(
            """INSERT INTO br_workspace.presence(project_id,role,session_id,name,field,seen,link_id)
            VALUES (%s,%s,%s,%s,%s,NOW(),%s)
            ON CONFLICT(project_id,role,session_id) DO UPDATE SET name=excluded.name,
            field=excluded.field,seen=NOW() WHERE br_workspace.presence.link_id IS NOT DISTINCT FROM excluded.link_id""",
            (
                project_id,
                role,
                data.session_id,
                data.name,
                field, row.get("link_id"),
            ),
        )
        people = conn.execute(
            """SELECT role,session_id,name,field FROM br_workspace.presence
             WHERE project_id=%s AND (role='developer' OR EXISTS(
             SELECT 1 FROM br_workspace.links l WHERE l.id=link_id AND l.revoked_at IS NULL
             AND l.expires_at>now())) ORDER BY seen DESC LIMIT 51""",
            (project_id,),
        ).fetchall()
        if len(people) > 50:
            raise HTTPException(429, "Room full.")
        for person in people:
            person["public_id"]=uuid5(project_id,str(person["session_id"]))
            if person["role"]!=role or person["session_id"]!=data.session_id:
                person["session_id"]=uuid5(project_id, str(person["session_id"]))
            if not can_edit(row, person["role"]):
                person["field"] = None
        return dict(
            people=people,reader=activity.actor.get(),
            revision=row["revision"],
            locked=row["locked"],
            can_edit=can_edit(row, role),
            unread=unread(conn, project_id, role),
        )


def personal(conn,pid,reader,count=False):
    select = "count(*) AS n" if count else "id,actor,person,action,revision,changes,delta,created_at"
    rows=conn.execute(f"""SELECT {select} FROM briefready_activity
        WHERE project_id=%s AND author_id IS DISTINCT FROM %s AND id>coalesce(
        (SELECT event FROM br_workspace.read_by WHERE project_id=%s AND reader=%s),0)"""
        + ("" if count else " ORDER BY id LIMIT 50"), (pid,reader,pid,reader)).fetchall()
    return rows[0]["n"] if count else rows

def unread(conn, pid, role):
    if reader:=activity.actor.get():
        return personal(conn,pid,reader,True)
    return conn.execute(
        """SELECT count(*) AS n FROM briefready_activity WHERE project_id=%s AND actor<>%s
       AND id>coalesce((SELECT cursor_id FROM br_workspace.receipts WHERE project_id=%s AND role=%s),0)""",
        (pid, role, pid, role),
    ).fetchone()["n"]


@router.get("/notifications")
def inbox(project_id: UUID, token: str = auth):
    with db_transaction() as conn:
        _, role = get_project_row(conn, project_id, token)
        if reader:=activity.actor.get():
            return personal(conn,project_id,reader)
        return conn.execute(
            """SELECT id,actor,action,revision,changes,created_at FROM briefready_activity
            WHERE project_id=%s AND actor<>%s AND id>coalesce((SELECT cursor_id FROM br_workspace.receipts
            WHERE project_id=%s AND role=%s),0) ORDER BY id LIMIT 50""",
            (project_id, role, project_id, role),
        ).fetchall()


class Receipt(StrictModel):
    through: int = Field(gt=0, le=9223372036854775807)


@router.post("/notifications/read")
def mark_read(project_id: UUID, data: Receipt, token: str = auth):
    with db_transaction() as conn:
        _, role = get_project_row(conn, project_id, token)
        if reader:=activity.actor.get():
            if not conn.execute("""INSERT INTO br_workspace.read_by AS r
                SELECT project_id,%s,id FROM briefready_activity WHERE project_id=%s AND id=%s
                AND author_id IS DISTINCT FROM %s
                ON CONFLICT(project_id,reader) DO UPDATE SET event=greatest(r.event,excluded.event)
                RETURNING event""",(reader,project_id,data.through,reader)).fetchone():
                raise HTTPException(422,"Unknown notification.")
            return {"unread":unread(conn,project_id,role)}
        if not conn.execute(
            """INSERT INTO br_workspace.receipts AS r
          SELECT project_id,%s,id FROM briefready_activity WHERE project_id=%s AND id=%s AND actor<>%s
          ON CONFLICT(project_id,role) DO UPDATE SET cursor_id=greatest(r.cursor_id,excluded.cursor_id)
          RETURNING cursor_id""",
            (role, project_id, data.through, role),
        ).fetchone():
            raise HTTPException(422, "Unknown notification.")
        return {"unread": unread(conn, project_id, role)}


def differences(a, b, path=()):
    if isinstance(a, dict) and isinstance(b, dict):
        for key in sorted(a.keys() | b.keys()):
            if key in a and key in b:
                yield from differences(a[key], b[key], path + (key,))
            else:
                yield dict(
                    path=path + (key,),
                    old=a.get(key),
                    new=b.get(key),
                    operation="added" if key in b else "removed",
                )
    elif (
        isinstance(a, list)
        and isinstance(b, list)
        and all(isinstance(i, dict) and "id" in i for i in a + b)
    ):
        left, right = ({i["id"]: i for i in items} for items in (a, b))
        yield from differences(left, right, path)
        if left.keys() == right.keys() and list(left) != list(right):
            yield dict(
                path=path, operation="reordered", old=list(left), new=list(right)
            )
    elif a != b:
        yield dict(path=path, operation="updated", old=a, new=b)


@router.get("/versions/{revision}/compare/{other}")
def compare(project_id: UUID, revision: int, other: int, token: str = auth):
    with db_transaction() as conn:
        get_project_row(conn, project_id, token)
        return list(
            differences(
                snapshot(conn, project_id, revision)["content"],
                snapshot(conn, project_id, other)["content"],
            )
        )
