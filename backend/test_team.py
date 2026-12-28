"""Use only the disposable integration database."""

import os
from unittest import TestCase, skipUnless
from unittest.mock import patch
from uuid import uuid4
from fastapi.testclient import TestClient
from database import connect_db, initialize_database
from main import app
from test_portal import demo_content
from test_round3 import auth


def person(h, name):
    return dict(h, **{"X-Participant": str(uuid4()), "X-Display-Name": name})


@skipUnless(
    os.getenv("BRIEFREADY_RUN_DB_TESTS") == "1", "Use an isolated test database"
)
class TeamCases(TestCase):
    @classmethod
    def setUpClass(cls):
        initialize_database()

    def setUp(self):
        self.c = TestClient(app)
        self.addCleanup(self.c.close)
        self.url, self.owner, self.guest = self.create()
        self.rev = {"expected_revision": 1}

    def create(self):
        d = demo_content()
        d["execution"] = {"criteria": {"D1": "Slot is booked."}}
        d["report"]["questions"][0]["priority"] = "medium"
        res = self.c.post("/api/projects", json={"content": d})
        self.assertEqual(res.status_code, 201, res.text)
        data = res.json()
        pid = data["project"]["id"]
        self.addCleanup(self.delete, pid)
        return (
            "/api/projects/" + pid,
            person(auth(data["owner_token"]), "Favian"),
            person(auth(data["client_token"]), "Ananya"),
        )

    def delete(self, pid):
        with connect_db() as conn:
            conn.execute("DELETE FROM briefready_projects WHERE id=%s", (pid,))

    def post(self, suffix, h=None, **kw):
        return self.c.post(
            self.url + suffix, headers=h or self.owner, json={**self.rev, **kw}
        )

    def test_signatures(self):
        links = [
            self.post("/links", label=label).json() for label in ("Manager", "Designer")
        ]
        for index, l in enumerate(links):
            path = "/links/" + l["id"] + "/signer"
            self.assertEqual(
                self.post(path, self.guest, required=True).status_code, 403
            )
            self.assertEqual(
                self.post(path, required=True).json()["revision"], index + 2
            )
            self.rev["expected_revision"] += 1
        self.assertEqual(self.post("/approve", self.guest).status_code, 403)
        self.assertTrue(self.post("/approve").json()["developer_approved"])
        for i, l in enumerate(links):
            h = person(auth(l["token"]), l["label"])
            for _ in range(2):
                result = self.post("/approve", h).json()
                self.assertEqual(result["locked"], bool(i))
                self.assertTrue(result["signed_by_me"])
                self.assertTrue(self.c.get(self.url, headers=h).json()["signed_by_me"])
        handoff = self.c.get(self.url + "/handoff?revision=3", headers=self.owner)
        self.assertEqual(len(handoff.json()["representatives"]), 2)
        self.assertEqual(self.post(path, required=False).status_code, 423)
        self.assertFalse(self.post("/reopen").json()["locked"])
        status = self.c.get(self.url + "/readiness", headers=self.owner).json()
        self.assertFalse(any(s["signed_at"] for s in status["signers"]))

    def test_account_bookmarks(self):
        username = uuid4().hex
        data = {"username": username, "password": uuid4().hex}
        prefix = "/api/accounts/"
        self.assertEqual(self.c.post(prefix + "register", json=data).status_code, 200)
        self.addCleanup(self.drop_user, username)
        self.assertEqual(
            self.c.post(
                prefix + "login", json=dict(data, password=uuid4().hex)
            ).status_code,
            401,
        )
        h = auth(self.c.post(prefix + "login", json=data).json()["token"])
        self.assertEqual(self.c.get(self.url, headers=h).status_code, 404)
        for who, status in [(self.guest, 403), (self.owner, 200)]:
            self.assertEqual(
                self.c.put(
                    "/api/accounts" + self.url[4:],
                    headers=h,
                    json={"owner_token": who["Authorization"].split()[1]},
                ).status_code,
                status,
            )
        self.assertEqual(len(self.c.get(prefix + "projects", headers=h).json()), 1)
        self.assertEqual(self.c.get(self.url, headers=h).json()["role"], "developer")
        other, _, _ = self.create()
        self.assertEqual(self.c.get(other, headers=h).status_code, 404)
        self.post("/rotate-owner")
        self.assertEqual(self.c.get(self.url, headers=h).status_code, 404)
        self.c.delete(prefix + "session", headers=h)
        self.assertEqual(self.c.get(prefix + "projects", headers=h).status_code, 401)

    def drop_user(self, name):
        with connect_db() as conn:
            conn.execute("DELETE FROM br_workspace.accounts WHERE username=%s", (name,))

    def test_attachments(self):
        other, other_owner, _ = self.create()
        path = self.url + "/documents"
        rec = self.c.post(
            path + "?expected_revision=1",
            headers={**self.guest, "X-File-Name": "sample.txt"},
            content=b"test",
        )
        self.assertEqual(rec.status_code, 201, rec.text)
        suffix = "/documents/" + rec.json()["id"]
        self.assertEqual(
            self.c.get(other + suffix, headers=other_owner).status_code, 404
        )
        res = self.c.get(self.url + suffix, headers=self.owner)
        self.assertEqual(res.content, b"test")
        self.assertIn("attachment", res.headers["Content-Disposition"])
        for h, expected in [(self.guest, 403), (self.owner, 200)]:
            self.assertEqual(
                self.c.request(
                    "DELETE", self.url + suffix, json=self.rev, headers=h
                ).status_code,
                expected,
            )
        self.assertEqual(
            self.c.get(self.url + suffix, headers=self.owner).status_code, 404
        )

    def test_discussion_and_receipts(self):
        b = person(self.guest, "Blair")
        p = self.post(
            "/discussion",
            self.guest,
            requirement="R1",
            message="Please add pickup.",
            change=True,
        )
        self.assertEqual(p.status_code, 201)
        parent = p.json()["id"]
        self.assertEqual(
            self.post("/discussion", b, message="Agreed", parent=parent).status_code,
            201,
        )
        inbox = self.c.get(self.url + "/notifications", headers=b).json()
        self.assertEqual(inbox[-1]["person"], "Ananya")
        self.assertEqual(
            self.c.post(
                self.url + "/notifications/read",
                headers=b,
                json={"through": inbox[-1]["id"]},
            ).json()["unread"],
            0,
        )
        self.assertEqual(
            self.c.get(self.url + "/notifications", headers=self.guest).json()[-1][
                "person"
            ],
            "Blair",
        )
        self.assertEqual(self.post("/approve").status_code, 409)
        path = f"/discussion/{parent}/resolve"
        self.assertEqual(
            self.post(path, self.guest, outcome="declined", reason="No").status_code,
            403,
        )
        self.assertEqual(
            self.post(path, outcome="addressed", reason="Added").status_code, 409
        )
        self.assertEqual(
            self.post(path, outcome="declined", reason="Later release").status_code, 200
        )
        self.assertEqual(self.post("/approve").status_code, 200)

    def test_field_reservations_and_events(self):
        sid = str(uuid4())

        def visit(h, key, session):
            return self.c.post(
                self.url + "/presence",
                headers=h,
                json=dict(name="M", field=key, session_id=session),
            ).json()

        self.assertFalse(visit(self.guest, "title", str(uuid4()))["people"][0]["field"])
        self.assertEqual(
            visit(self.owner, "req:R1", sid)["people"][0]["field"], "req:R1"
        )
        d = self.c.get(self.url, headers=self.owner).json()["content"]
        d["report"]["requirements"][0]["title"] = "New name"
        for s, status in [(str(uuid4()), 423), (sid, 200)]:
            self.assertEqual(
                self.c.put(
                    self.url,
                    headers=self.owner,
                    json=dict(self.rev, session_id=s, content=d),
                ).status_code,
                status,
            )
        last = self.c.get(self.url + "/notifications", headers=self.guest).json()[-1]
        self.assertTrue(
            any(
                x["old"] == "Booking website" and x["new"] == "New name"
                for x in last["delta"]
            )
        )

    def test_live(self):
        from starlette.websockets import WebSocketDisconnect

        url = self.url + "/live"
        with (
            self.assertRaises(WebSocketDisconnect),
            self.c.websocket_connect(url, headers={"origin": "https://example.org"}),
        ):
            pass
        with TestClient(app) as client:
            with client.websocket_connect(
                url, headers={"origin": "http://localhost:5173"}
            ) as ws:
                ws.send_json(
                    dict(
                        token=self.guest["Authorization"].split()[1],
                        session=str(uuid4()),
                    )
                )
                self.assertEqual(ws.receive_json(), {"type": "ready"})
                response = client.post(
                    self.url + "/discussion",
                    headers=self.owner,
                    json=dict(self.rev, message="Private comment"),
                )
                self.assertEqual(response.status_code, 201)
                self.assertEqual(ws.receive_json(), {"type": "refresh"})

    def test_alerts(self):
        values = dict(
            SMTP_USER="sender@example.org",
            SMTP_HOST="example.org",
            SMTP_PASSWORD="test",
            BRIEFREADY_ALERT_TO="owner@example.org",
        )
        with patch.dict(os.environ, values), patch("smtplib.SMTP_SSL") as smtp:
            url = self.url + "/alerts"
            self.assertEqual(
                self.c.put(url, headers=self.guest, json={"email": True}).status_code,
                422,
            )
            self.assertEqual(
                self.c.put(url, headers=self.owner, json={"email": True}).status_code,
                200,
            )
            self.post("/discussion", self.guest, message="secret project message")
            send = smtp.return_value.__enter__.return_value.send_message
            send.assert_called_once()
            self.assertNotIn("secret project", str(send.call_args.args[0]))

    def test_push_privacy_and_revocation(self):
        settings = {
            "VAPID_PRIVATE_KEY": "dummy",
            "VAPID_PUBLIC_KEY": "public",
            "VAPID_SUBJECT": "mailto:example@example.org",
        }
        sub = {
            "keys": {"p256dh": "a" * 87, "auth": "a" * 22},
            "endpoint": "https://fcm.googleapis.com/fcm/send/opaque",
        }
        with patch.dict(os.environ, settings), patch("pywebpush.webpush") as send:
            link = self.post("/links", label="Reviewer").json()
            who = person(auth(link["token"]), "Designer")
            path = self.url + "/alerts"
            self.assertEqual(
                self.c.put(
                    path,
                    headers=who,
                    json={"push": dict(sub, endpoint="https://example.org/no")},
                ).status_code,
                422,
            )
            self.assertEqual(
                self.c.put(path, headers=who, json={"push": sub}).status_code, 200
            )
            self.post("/discussion", message="private project information")
            send.assert_called_once()
            self.assertNotIn("private project", send.call_args.args[1])
            self.post("/links/" + link["id"] + "/revoke")
            self.post("/discussion", message="revoked")
            send.assert_called_once()

    def test_design_privacy(self):
        from types import SimpleNamespace as Obj

        with patch("ai_client.get_client") as provider:
            create = provider.return_value.chat.completions.create
            create.return_value = Obj(
                choices=[
                    Obj(
                        message=Obj(
                            content='{"font":"serif","accent":"#112233","headline":"Shop","action":"Explore"}'
                        )
                    )
                ]
            )
            r = self.c.post(
                self.url + "/design",
                headers=self.owner,
                json=dict(mood="minimal", industry="services"),
            )
            self.assertEqual(r.json()["accent"], "#112233")
            self.assertEqual(
                create.call_args.kwargs["messages"][1]["content"], "minimal services"
            )
            self.assertNotIn("appointment", str(create.call_args))
