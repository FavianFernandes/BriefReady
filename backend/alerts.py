"""Opt-in, content-free alerts. The durable inbox remains authoritative."""

import os, ssl, smtplib
from uuid import UUID
from contextvars import ContextVar
from email.message import EmailMessage
from threading import BoundedSemaphore
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from psycopg.types.json import Jsonb
from portal import (
    StrictModel,
    require_token,
    db_transaction,
    get_project_row,
    token_hash,
)
import activity

router = APIRouter(prefix="/api/projects/{project_id}", tags=["Notifications"])
pending = ContextVar("outgoing", default=None)
workers = BoundedSemaphore(2)


class Keys(StrictModel):
    auth: str = Field(pattern=r"^[a-zA-Z0-9_-]{22}$")
    p256dh: str = Field(pattern=r"^[a-zA-Z0-9_-]{87}$")


class Subscription(StrictModel):
    endpoint: str = Field(
        max_length=1024,
        pattern=r"^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_~.:/-]+$",
    )
    keys: Keys


class Choice(StrictModel):
    email: bool = False
    push: Subscription | None = None


def config(role):
    return dict(
        email_available=role == "developer"
        and all(
            os.getenv(k)
            for k in ("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "BRIEFREADY_ALERT_TO")
        ),
        public_key=os.getenv("VAPID_PUBLIC_KEY")
        if os.getenv("VAPID_PRIVATE_KEY") and os.getenv("VAPID_SUBJECT")
        else None,
    )


@router.get("/alerts")
def settings(project_id: UUID, token: str = Depends(require_token)):
    with db_transaction() as conn:
        _, role = get_project_row(conn, project_id, token)
        state = conn.execute(
            "SELECT email IS NOT NULL AS email,push IS NOT NULL AS push FROM br_workspace.subscriptions WHERE project_id=%s AND reader=%s",
            (project_id, activity.actor.get()),
        ).fetchone()
        return {**config(role), **(state or dict(email=False, push=False))}


@router.put("/alerts")
def configure(project_id: UUID, data: Choice, token: str = Depends(require_token)):
    with db_transaction() as conn:
        row, role = get_project_row(conn, project_id, token, True)
        reader = activity.actor.get()
        options = config(role)
        if (
            not reader
            or (data.email and not options["email_available"])
            or (data.push and not options["public_key"])
        ):
            raise HTTPException(422, "Alert channel unavailable.")
        conn.execute(
            "DELETE FROM br_workspace.subscriptions WHERE project_id=%s AND reader=%s",
            (project_id, reader),
        )
        if data.push or data.email:
            if (
                conn.execute(
                    "SELECT count(*) n FROM br_workspace.subscriptions WHERE project_id=%s",
                    (project_id,),
                ).fetchone()["n"]
                >= 32
            ):
                raise HTTPException(409, "Remove another subscription first.")
            conn.execute(
                "INSERT INTO br_workspace.subscriptions VALUES(%s,%s,%s,%s,%s)",
                (
                    project_id,
                    reader,
                    token_hash(token),
                    os.getenv("BRIEFREADY_ALERT_TO") if data.email else None,
                    Jsonb(data.push.model_dump()) if data.push else None,
                ),
            )
        return {"email": data.email, "push": bool(data.push)}


def deliver(project, author, role):
    if not workers.acquire(False):
        return
    try:
        with db_transaction() as conn:
            targets = conn.execute(
                """SELECT s.* FROM br_workspace.subscriptions s
             JOIN briefready_projects p ON p.id=s.project_id
             WHERE s.project_id=%s AND reader IS DISTINCT FROM %s AND (
              s.credential=p.owner_token_hash OR EXISTS(SELECT 1 FROM br_workspace.links l
               WHERE l.project_id=p.id AND l.kind='client' AND l.token_hash=s.credential
               AND revoked_at IS NULL AND expires_at>now()) OR EXISTS(
                SELECT 1 FROM br_workspace.sessions a JOIN br_workspace.bookmarks b ON a.account_id=b.account_id
                WHERE a.digest=s.credential AND a.expires>now() AND b.project_id=p.id AND b.owner_digest=p.owner_token_hash))""",
                (project, author),
            ).fetchall()
        sent = set()
        for t in targets:
            msg = (
                "New activity in BriefReady. Open your private workspace to review it."
            )
            if (
                role == "client"
                and t["email"]
                and t["email"] == os.getenv("BRIEFREADY_ALERT_TO")
                and t["email"] not in sent
            ):
                sent.add(t["email"])
                try:
                    mail = EmailMessage()
                    mail["From"] = os.environ["SMTP_USER"]
                    mail["To"] = t["email"]
                    mail["Subject"] = "BriefReady review update"
                    mail.set_content(msg)
                    with smtplib.SMTP_SSL(
                        os.environ["SMTP_HOST"],
                        int(os.getenv("SMTP_PORT", "465")),
                        context=ssl.create_default_context(),
                        timeout=5,
                    ) as s:
                        s.login(os.environ["SMTP_USER"], os.environ["SMTP_PASSWORD"])
                        s.send_message(mail)
                except Exception:
                    print("BriefReady email delivery unavailable")
            if t["push"] and t["push"]["endpoint"] not in sent:
                sent.add(t["push"]["endpoint"])
                try:
                    import requests
                    from pywebpush import webpush

                    with requests.Session() as http:
                        http.max_redirects = 0
                        webpush(
                            t["push"],
                            msg,
                            vapid_private_key=os.environ["VAPID_PRIVATE_KEY"],
                            vapid_claims={"sub": os.environ["VAPID_SUBJECT"]},
                            ttl=300,
                            timeout=4,
                            requests_session=http,
                        )
                except Exception:
                    print("BriefReady push delivery unavailable")
    except Exception:
        print("BriefReady alerts unavailable. Check the project inbox.")
    finally:
        workers.release()
