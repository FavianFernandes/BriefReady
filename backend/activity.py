"""Per-browser receipts. Names identify a display session, never grant access."""

from contextvars import ContextVar
from hashlib import sha256
from urllib.parse import unquote
from uuid import UUID
from psycopg.types.json import Jsonb
from itertools import islice
import re

identity = ContextVar("identity", default=(None, None))


def participant(request):
    try:
        session = str(UUID(request.headers.get("x-participant", "")))
    except ValueError:
        return None, None
    name = unquote(request.headers.get("x-display-name", ""))
    name = re.sub(r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]", "", name).strip()[:48]
    return session, name


def display(role):
    return identity.get()[1] or role.title()


def reader(project, token):
    sid, _ = identity.get()
    if sid:
        return sha256(f"{project}/{token}/{sid}".encode()).hexdigest()


actor = ContextVar("actor", default=None)


def log(conn, pid, role, action, revision, changes):
    from alerts import pending

    if pending.get() is not None:
        pending.get().append((pid, actor.get(), role))
    delta = []
    if action in ("content_updated", "decision_accepted", "restored", "image_added"):
        from collaboration import differences

        pair = conn.execute(
            "SELECT content FROM br_workspace.versions WHERE project_id=%s AND revision IN (%s,%s) ORDER BY revision",
            (pid, revision - 1, revision),
        ).fetchall()
        if len(pair) == 2:
            for item in islice(differences(*[x["content"] for x in pair]), 20):
                delta.append(
                    dict(
                        path=item["path"],
                        **{
                            k: str(item.get(k) if item.get(k) is not None else "")[:240]
                            for k in ("old", "new")
                        },
                    )
                )
    conn.execute(
        """INSERT INTO briefready_activity(project_id,actor,action,revision,changes,person,author_id,delta)
        VALUES(%s,%s,%s,%s,%s,%s,%s,%s)""",
        (
            pid,
            role,
            action,
            revision,
            Jsonb(list(changes)),
            display(role),
            actor.get(),
            Jsonb(delta),
        ),
    )


def fields(content):
    result = {"title": content["title"], "execution": content.get("execution", {})}
    for group, prefix in (
        ("requirements", "req:"),
        ("checklist", "task:"),
        ("questions", "question:"),
    ):
        for x in content["report"][group]:
            result[prefix + x["id"]] = x
    for i, b in enumerate(content["report"]["draft_brief"]):
        result["brief:" + str(i)] = b
    for key, control in content.get("controls", {}).items():
        result["control:" + key] = control
    for p in content["polls"]:
        result["poll:" + p["id"]] = p
    return result


def reserved(conn, row, role, session, changed):
    from fastapi import HTTPException

    if (
        changed
        and conn.execute(
            """SELECT 1 FROM br_workspace.presence p
        WHERE project_id=%s AND field=ANY(%s) AND seen>NOW()-interval '45 seconds'
        AND (session_id IS DISTINCT FROM %s OR role<>%s OR link_id IS DISTINCT FROM %s)
        AND (role='developer' OR EXISTS (SELECT 1 FROM br_workspace.links l
            WHERE l.id=p.link_id AND l.revoked_at IS NULL AND l.expires_at>NOW())) LIMIT 1""",
            (row["id"], list(changed), session, role, row.get("link_id")),
        ).fetchone()
    ):
        raise HTTPException(
            423, "Another participant is editing this field. Refresh after they finish."
        )


def signers(conn, pid, rev):
    return conn.execute(
        """SELECT l.id,l.label,l.revoked_at IS NULL AND l.expires_at>now() AS active,
         s.person,s.signed_at FROM br_workspace.links l LEFT JOIN br_workspace.signatures s
         ON s.link_id=l.id AND s.revision=%s WHERE l.project_id=%s AND l.required ORDER BY l.issued_at""",
        (rev, pid),
    ).fetchall()


def pending(conn, row):
    if row["locked"]:
        return []  # Post-signature requests belong to the next review.
    return [
        dict(
            code="request",
            id=str(m["id"]),
            action="Resolve this change request in Team before approval.",
        )
        for m in conn.execute(
            "SELECT id FROM br_workspace.discussion WHERE project_id=%s AND status='open' ORDER BY id",
            (row["id"],),
        ).fetchall()
    ]
