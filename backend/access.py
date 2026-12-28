"""Scoped links are bearer capabilities. Only their hashes survive issuance."""

import secrets
from uuid import UUID, uuid4
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from psycopg.types.json import Jsonb
from portal import (
    RevisionRequest,
    require_owner,
    require_edit,
    require_token,
    require_revision,
    get_project_row,
    db_transaction,
    record_activity,
    token_hash,
)

router = APIRouter(prefix="/api/projects/{project_id}", tags=["Access"])
auth = Depends(require_token)


class LinkRequest(RevisionRequest):
    label: str = Field(min_length=1, max_length=80)
    expires_in_hours: int = Field(default=168, ge=1, le=2160)


class DeleteRequest(RevisionRequest):
    confirm: Literal["DELETE"]


def owner(conn, pid, token, data):
    row, role = get_project_row(conn, pid, token, True)
    require_owner(role)
    require_revision(row, data.expected_revision)
    return row


def issue(conn, pid, data, payload=None):
    kind = "handoff" if payload is not None else "client"
    count = conn.execute(
        "SELECT count(*) AS n FROM br_workspace.links WHERE project_id=%s AND revoked_at IS NULL AND expires_at>NOW()",
        (pid,),
    ).fetchone()
    if count["n"] >= 30:
        raise HTTPException(409, "Revoke unused links before creating another.")
    key = secrets.token_urlsafe(32)
    item = conn.execute(
        """INSERT INTO br_workspace.links
      (id,project_id,token_hash,label,kind,expires_at,payload)
      VALUES(%s,%s,%s,%s,%s,NOW()+%s*interval '1 hour',%s)
      RETURNING id,label,kind,expires_at""",
        (
            uuid4(),
            pid,
            token_hash(key),
            data.label,
            kind,
            data.expires_in_hours,
            Jsonb(payload) if payload else None,
        ),
    ).fetchone()
    record_activity(
        conn, pid, "developer", kind + "_link_created", data.expected_revision
    )
    return {**item, "token": key}


@router.get("/links")
def links(project_id: UUID, token: str = auth):
    with db_transaction() as conn:
        _, role = get_project_row(conn, project_id, token)
        require_owner(role)
        return conn.execute(
            """SELECT id,label,kind,required,issued_at,expires_at,revoked_at,
            payload->'revision' AS revision,revoked_at IS NULL AND expires_at>NOW() AS active
            FROM br_workspace.links WHERE project_id=%s ORDER BY issued_at DESC""",
            (project_id,),
        ).fetchall()


@router.post("/links", status_code=201)
def invite(project_id: UUID, data: LinkRequest, token: str = auth):
    with db_transaction() as conn:
        owner(conn, project_id, token, data)
        return issue(conn, project_id, data)


@router.post("/links/{link_id}/revoke")
def revoke(project_id: UUID, link_id: UUID, data: RevisionRequest, token: str = auth):
    with db_transaction() as conn:
        owner(conn, project_id, token, data)
        rec = conn.execute(
            """UPDATE br_workspace.links SET revoked_at=NOW()
         WHERE project_id=%s AND id=%s AND revoked_at IS NULL RETURNING kind""",
            (project_id, link_id),
        ).fetchone()
        if not rec:
            raise HTTPException(404, "Active link not found.")
        conn.execute(
            "DELETE FROM br_workspace.presence WHERE project_id=%s AND link_id=%s",
            (project_id, link_id),
        )
        record_activity(
            conn,
            project_id,
            "developer",
            rec["kind"] + "_link_revoked",
            data.expected_revision,
        )
        return {"revoked": True}


@router.post("/rotate-owner")
def rotate(project_id: UUID, data: RevisionRequest, token: str = auth):
    with db_transaction() as conn:
        owner(conn, project_id, token, data)
        key = secrets.token_urlsafe(32)
        conn.execute("DELETE FROM br_workspace.presence WHERE project_id=%s AND role='developer'",(project_id,))
        conn.execute("DELETE FROM br_workspace.bookmarks WHERE project_id=%s",(project_id,))
        conn.execute(
            "UPDATE briefready_projects SET owner_token_hash=%s WHERE id=%s",
            (token_hash(key), project_id),
        )
        record_activity(
            conn, project_id, "developer", "owner_rotated", data.expected_revision
        )
        return {"owner_token": key}


@router.post("/deny-access")
def deny(project_id: UUID, data: RevisionRequest, token: str = auth):
    with db_transaction() as conn:
        row = owner(conn, project_id, token, data)
        if not row["access_requested"]:
            raise HTTPException(409, "No pending access request.")
        conn.execute(
            "UPDATE briefready_projects SET access_requested=false,access_reason=NULL,updated_at=NOW() WHERE id=%s",
            (project_id,),
        )
        record_activity(conn, project_id, "developer", "access_denied", row["revision"])
        return {"denied": True}


@router.delete("")
def delete_project(project_id: UUID, data: DeleteRequest, token: str = auth):
    """Permanently remove this project and all dependent records in one transaction."""
    with db_transaction() as conn:
        owner(conn, project_id, token, data)
        conn.execute("DELETE FROM briefready_projects WHERE id=%s", (project_id,))
        return {"deleted": True}


def referenced_images(content):
    return {
        UUID(ref["value"][6:])
        for ref in content.get("references", [])
        if ref["kind"] == "image" and ref["value"].startswith("asset:")
    }


@router.get("/images")
def image_inventory(project_id: UUID, token: str = auth):
    """Owner inventory, including images retained only by earlier revisions."""
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token)
        require_owner(role)
        live = referenced_images(row["content"])
        images = conn.execute(
            """SELECT id,octet_length(data) AS bytes FROM br_workspace.images
               WHERE project_id=%s ORDER BY id""",
            (project_id,),
        ).fetchall()
        if not images:
            return []
        labels = conn.execute(
            """SELECT DISTINCT ON (ref->>'value') ref->>'value' AS asset,
                      ref->>'label' AS label,revision
               FROM br_workspace.versions v
               CROSS JOIN LATERAL jsonb_array_elements(v.content->'references') ref
               WHERE project_id=%s AND ref->>'kind'='image' AND ref->>'value' LIKE 'asset:%%'
               ORDER BY ref->>'value',revision DESC""",
            (project_id,),
        ).fetchall()
        last = {r["asset"]: r for r in labels}
        for item in images:
            info = last.get("asset:" + item["id"].hex, {})
            item.update(
                attached=item["id"] in live,
                label=info.get("label", "Uploaded image"),
                last_revision=info.get("revision"),
            )
        return images


@router.delete("/images/{image_id}")
def erase_image(
    project_id: UUID, image_id: UUID, data: DeleteRequest, token: str = auth
):
    """Erase detached bytes only. Never rewrite historical approvals."""
    with db_transaction() as conn:
        row = owner(conn, project_id, token, data)
        require_edit(row, "developer")
        if image_id in referenced_images(row["content"]):
            raise HTTPException(
                409, "Remove this reference from the current board and save first."
            )
        item = conn.execute(
            "DELETE FROM br_workspace.images WHERE project_id=%s AND id=%s RETURNING id",
            (project_id, image_id),
        ).fetchone()
        if not item:
            raise HTTPException(404, "Image unavailable.")
        record_activity(
            conn,
            project_id,
            "developer",
            "image_erased",
            row["revision"],
            [str(image_id)],
        )
        return {"deleted": True}
