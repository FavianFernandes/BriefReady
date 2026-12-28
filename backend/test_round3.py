import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from io import BytesIO
from unittest.mock import patch
from uuid import UUID, uuid4

from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook
from database import initialize_database, connect_db
from main import app
from test_portal import demo_content
from test_interactive import example
from test_analyzer import make_item
from analyzer import validate_extraction, ExtractionResult
from portal import ProjectContent
from intelligence import proposals, apply_decision, impact


def auth(key):
    return {"Authorization": "Bearer " + key}


def spec():
    d = demo_content()
    d["execution"] = {"criteria": {"D1": "=1+2"}}
    d["report"]["requirements"].append(
        dict(
            id="R2",
            title="Budget",
            detail="Not decided",
            category="budget",
            status="missing",
            evidence=None,
        )
    )
    d["report"]["questions"] = [
        dict(id="Q1", question="Budget?", priority="high", requirement_id="R2")
    ]
    d["controls"] = {"Q1": {"type": "budget", "required": True}}
    return d


amount = '{"min":"40000","max":"60000","currency":"INR"}'


class LocalChecks(unittest.TestCase):
    def setUp(self):
        self.c = TestClient(app)
        self.addCleanup(self.c.close)

    def test_privacy_gate(self):
        text = "📬 Asha <client@example.org> UPI demo@ybl, +91 99999 88888"
        with patch(
            "main.analyze_project", return_value=demo_content()["report"]
        ) as model:
            r = self.c.post("/api/privacy/preview", json={"request": text})
            self.assertNotIn("client@example", r.text)
            self.assertEqual(r.headers["cache-control"], "no-store")
            d = r.json()
            self.assertEqual(len(d["findings"]), 3)
            self.assertEqual(
                self.c.post("/api/analyze", json={"request": text}).status_code, 422
            )
            secret = "Password: SuperSecret"
            key = self.c.post("/api/privacy/preview", json={"request": secret}).json()[
                "reviewed_sha256"
            ]
            self.assertEqual(
                self.c.post(
                    "/api/analyze", json={"request": secret, "reviewed_sha256": key}
                ).status_code,
                422,
            )
            self.assertEqual(
                self.c.post(
                    "/api/analyze",
                    json={
                        "request": text + "!",
                        "reviewed_sha256": d["reviewed_sha256"],
                    },
                ).status_code,
                422,
            )
            model.assert_not_called()
            cleaned = "Build a site for [email]"
            self.assertEqual(
                self.c.post("/api/analyze", json={"request": cleaned}).status_code, 200
            )
            model.assert_called_once_with(cleaned)
            self.assertEqual(
                self.c.post(
                    "/api/analyze",
                    json={"request": text, "reviewed_sha256": d["reviewed_sha256"]},
                ).status_code,
                200,
            )

    def test_oversize_and_bad_input(self):
        result = self.c.post("/api/privacy/preview", json={"request": "private" * 2000})
        self.assertNotIn("private", result.text)
        self.assertEqual(
            self.c.post(
                "/api/privacy/preview", json={"request": "x" * 530000}
            ).status_code,
            413,
        )

    def test_literal_multiline(self):
        result = ExtractionResult(items=[make_item(evidence="a modern app")])
        validate_extraction(result, "Build a\nmodern  app.")
        self.assertEqual(result.items[0].evidence, "a\nmodern  app")

    def test_xlsx_csv(self):
        wb = Workbook()
        ws = wb.active
        ws.append(["Budget", "INR 45000", "=1+3", "hidden value"])
        ws.column_dimensions["D"].hidden = True
        wb.create_sheet("Private").sheet_state = "hidden"
        buf = BytesIO()
        wb.save(buf)
        res = self.c.post(
            "/api/extract", files={"file": ("scope.xlsx", buf.getvalue())}
        )
        self.assertEqual(res.status_code, 200, res.text)
        self.assertEqual(res.json()["text"], "[Sheet]\nBudget | INR 45000")
        self.assertEqual(
            self.c.post("/api/extract", files={"file": ("scope.csv", b"a,b")}).json()[
                "text"
            ],
            "a | b",
        )
        self.assertEqual(
            self.c.post("/api/extract", files={"file": ("x.xlsx", b"bad")}).status_code,
            422,
        )

    def test_thirteen_controls(self):
        for args in [
            ("text", "Maybe"),
            ("budget", amount),
            ("yes_no", "yes"),
            ("single", "B", ["A", "B"]),
            ("multiple", '["B","A"]', ["A", "B"]),
            ("locations", '["Goa"]'),
            ("image", "image1", ["image1", "image2"]),
            ("website", "website1", ["website1", "website2"]),
            ("font", "F1", ["F1", "F2"]),
            ("color", "#112233"),
            ("palette", "V1", ["V1", "V2"]),
            ("date", "2029-03-01"),
            ("image_reference", "image1"),
        ]:
            with self.subTest(kind=args[0]):
                c = ProjectContent.model_validate(example(*args)).model_dump()
                p = list(proposals(c, {}))[0]
                self.assertEqual(p["requirement_id"], "R1")
                self.assertTrue(p["warnings"])
                new, rid = apply_decision(
                    c, p, "R1", p["proposed"]["detail"], "feature"
                )
                self.assertEqual(
                    new["report"]["checklist"][0]["text"],
                    new["report"]["draft_brief"][0]["value"],
                )
                self.assertNotEqual(new, c)
                ProjectContent.model_validate(new)

    def test_impact_removal_and_new_requirement(self):
        c = spec()
        c["execution"]["dependencies"] = {"R2": ["R1"]}
        d = deepcopy(c)
        d["report"]["requirements"].pop(0)
        x = impact(c, d)["changes"][0]
        self.assertEqual(x["operation"], "removed")
        self.assertEqual(x["related_requirements"], ["R2"])
        self.assertEqual(x["deliverables"], ["D1"])
        self.assertEqual(impact(d, c)["changes"][0]["operation"], "added")


@unittest.skipUnless(
    os.getenv("BRIEFREADY_RUN_DB_TESTS") == "1",
    "Use an isolated PostgreSQL test database",
)
class ProjectTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        initialize_database()

    def setUp(self):
        self.c = TestClient(app)
        self.addCleanup(self.c.close)
        self.url, self.dev, self.client = self.create()
        self.pid = UUID(self.url.split("/")[-1])

    def create(self):
        result = self.c.post("/api/projects", json={"content": spec()})
        self.assertEqual(result.status_code, 201, result.text)
        d = result.json()
        self.addCleanup(self.remove, d["project"]["id"])
        return (
            "/api/projects/" + d["project"]["id"],
            auth(d["owner_token"]),
            auth(d["client_token"]),
        )

    def remove(self, pid):
        with connect_db() as conn:
            conn.execute("DELETE FROM briefready_projects WHERE id=%s", (pid,))

    def get(self, path="", h=None):
        return self.c.get(self.url + path, headers=h or self.dev)

    def post(self, path, body, h=None):
        return self.c.post(self.url + path, headers=h or self.dev, json=body)

    def put(self, d, n, h=None):
        return self.c.put(
            self.url, headers=h or self.dev, json={"expected_revision": n, "content": d}
        )

    def answered(self):
        c = self.get().json()["content"]
        c["answers"]["Q1"] = amount
        r = self.put(c, 1, self.client)
        self.assertEqual(r.status_code, 200, r.text)
        p = self.get("/readiness").json()["proposals"][0]
        return dict(
            source=p["source"],
            fingerprint=p["fingerprint"],
            expected_revision=2,
            outcome="accept",
        )

    def approved(self):
        r = self.post("/reviews", self.answered())
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(
            r.json()["content"]["report"]["requirements"][1]["status"], "confirmed"
        )
        for h in (self.dev, self.client):
            self.assertEqual(
                self.post("/approve", dict(expected_revision=3), h).status_code, 200
            )
        r = self.get("/readiness").json()
        self.assertTrue(r["ready"], r)

    def test_links_and_rotation(self):
        body = dict(expected_revision=1, label="Guest", expires_in_hours=2)
        self.assertEqual(self.post("/links", body, self.client).status_code, 403)
        self.assertEqual(self.get("/links", self.client).status_code, 403)
        link = self.post("/links", body).json()
        h = auth(link["token"])
        self.assertEqual(self.get("", h).status_code, 200)
        self.assertNotIn(link["token"], self.get("/links").text)
        with connect_db() as conn:
            conn.execute(
                "UPDATE br_workspace.links SET expires_at=NOW() WHERE id=%s",
                (link["id"],),
            )
        self.assertEqual(self.get("/versions", h).status_code, 404)
        req = {"expected_revision": 1}
        self.assertEqual(
            self.post("/links/" + str(self.pid) + "/revoke", req).status_code, 200
        )
        initialize_database()
        self.assertEqual(self.get("", self.client).status_code, 404)
        new = self.post("/rotate-owner", req).json()
        self.assertEqual(self.get().status_code, 404)
        self.assertEqual(self.get("", auth(new["owner_token"])).status_code, 200)

    def test_isolation(self):
        other, dev2, client2 = self.create()
        for h in [dev2, client2]:
            for path in (
                "",
                "/reviews",
                "/links",
                "/versions",
                "/readiness",
                "/notifications",
                "/activity",
                "/versions/1/impact/1",
                "/images/" + str(uuid4()),
                "/handoff?revision=1",
            ):
                self.assertEqual(self.get(path, h).status_code, 404, path)
            self.assertEqual(self.put(spec(), 1, h).status_code, 404)
            self.assertEqual(
                self.post(
                    "/links", dict(expected_revision=1, label="x"), h
                ).status_code,
                404,
            )
            self.assertEqual(
                self.post(
                    "/handoff", dict(expected_revision=1, label="x"), h
                ).status_code,
                404,
            )
            self.assertEqual(
                self.c.request(
                    "DELETE",
                    self.url,
                    headers=h,
                    json={"expected_revision": 1, "confirm": "DELETE"},
                ).status_code,
                404,
            )
        self.assertEqual(
            self.post(
                "/links/" + other.split("/")[-1] + "/revoke", dict(expected_revision=1)
            ).status_code,
            404,
        )
        self.assertEqual(self.c.get(other, headers=client2).status_code, 200)

    def test_cannot_bypass_review(self):
        for change in ("report", "title", "execution", "polls", "references"):
            d = spec()
            if change == "report":
                d["report"]["requirements"][0]["detail"] = "Injected"
            if change == "title":
                d["title"] = "Renamed"
            if change == "execution":
                d["execution"]["criteria"] = {}
            if change == "polls":
                d["polls"] = []
            if change == "references":
                d["references"] = []
            self.assertEqual(self.put(d, 1, self.client).status_code, 403, change)
        self.assertEqual(self.get("/handoff?revision=1").status_code, 409)
        req = self.answered()
        self.assertEqual(self.post("/reviews", req, self.client).status_code, 403)
        self.assertEqual(
            self.post("/reviews", dict(req, fingerprint="0" * 64)).status_code, 409
        )
        self.assertEqual(
            self.post("/reviews", dict(req, outcome="reject")).status_code, 422
        )
        r = self.post(
            "/reviews", dict(req, outcome="reject", reason="Need tax breakdown")
        )
        self.assertEqual(
            r.json()["content"]["report"]["requirements"][1]["status"], "missing"
        )
        self.assertIn(
            "rejected", [b["code"] for b in self.get("/readiness").json()["blockers"]]
        )
        self.assertEqual(self.post("/reviews", req).status_code, 409)

    def test_concurrent_review(self):
        req = self.answered()
        with ThreadPoolExecutor(2) as pool:
            codes = list(
                pool.map(lambda _: self.post("/reviews", req).status_code, range(2))
            )
        self.assertEqual(sorted(codes), [200, 409])
        self.assertEqual(len(self.get("/reviews").json()), 1)

    def test_poll_and_changed_decision(self):
        req = self.answered()
        self.post("/reviews", req)
        c = self.get().json()["content"]
        c["answers"]["Q1"] = amount.replace("60000", "70000")
        c["polls"][0]["selected_option"] = "Minimal"
        r = self.put(c, 3, self.client)
        self.assertEqual(r.status_code, 200, r.text)
        p = self.get("/readiness").json()["proposals"]
        self.assertEqual(len(p), 2)
        self.assertTrue(p[0]["warnings"])
        self.assertEqual(
            self.post(
                "/reviews",
                dict(req, expected_revision=4, fingerprint=p[0]["fingerprint"]),
            ).status_code,
            422,
        )
        self.assertEqual(self.get("/reviews").json()[0]["trace"]["answer"], amount)

    def test_release_and_revocation(self):
        self.approved()
        req = dict(expected_revision=3, label="QA", expires_in_hours=2)
        self.assertEqual(self.post("/handoff", req, self.client).status_code, 403)
        link = self.post("/handoff", req).json()
        h = auth(link["token"])
        path = "/api/handoffs/" + link["id"]
        self.assertEqual(self.get("", h).status_code, 404)
        self.assertEqual(self.c.get(path, headers=self.client).status_code, 404)
        data = self.c.get(path, headers=h).json()
        self.assertEqual(data["revision"], 3)
        self.assertEqual(len(data["approvals"]), 2)
        self.assertNotIn("original_request", str(data))
        self.assertNotIn("token", str(data))
        x = self.c.get(path + "?format=xlsx", headers=h)
        wb = load_workbook(BytesIO(x.content))
        self.assertEqual(wb["Deliverables"]["D2"].data_type, "s")
        self.assertEqual(wb["Deliverables"]["D2"].value, "=1+2")
        self.assertEqual(
            self.post("/reopen", dict(expected_revision=3)).status_code, 200
        )
        self.assertEqual(self.get("/handoff?revision=3").status_code, 409)
        self.assertEqual(self.c.get(path, headers=h).json(), data)
        self.assertEqual(
            self.post(
                "/links/" + link["id"] + "/revoke", dict(expected_revision=4)
            ).status_code,
            200,
        )
        self.assertEqual(self.c.get(path, headers=h).status_code, 404)

    def test_permanent_image_erasure(self):
        from test_collaboration import png

        uploaded = self.c.post(
            self.url + "/images?expected_revision=1&label=Logo",
            headers={**self.client, "Content-Type": "image/png"},
            content=png(),
        )
        self.assertEqual(uploaded.status_code, 201)
        self.assertEqual(self.get("/images", self.client).status_code, 403)
        item = self.get("/images").json()[0]
        self.assertEqual(item["label"], "Logo")
        self.assertTrue(item["attached"])
        path = "/images/" + item["id"]

        def erase(headers, rev):
            return self.c.request(
                "DELETE",
                self.url + path,
                headers=headers,
                json={"expected_revision": rev, "confirm": "DELETE"},
            ).status_code

        _, other, _ = self.create()
        self.assertEqual(erase(other, 2), 404)
        self.assertEqual(erase(self.client, 2), 403)
        self.assertEqual(erase(self.dev, 2), 409)
        c = uploaded.json()["content"]
        c["references"] = []
        self.assertEqual(self.put(c, 2).status_code, 200)
        self.assertFalse(self.get("/images").json()[0]["attached"])
        self.assertEqual(erase(self.dev, 2), 409)
        self.assertEqual(erase(self.dev, 3), 200)
        self.assertEqual(self.get(path, self.client).status_code, 404)
        self.assertEqual(self.get("/images").json(), [])
        self.assertEqual(self.get("/versions/2").status_code, 200)
        self.assertEqual(
            self.post("/versions/2/restore", {"expected_revision": 3}).status_code, 409
        )

    def test_delete(self):
        self.approved()
        body = {"expected_revision": 3, "confirm": "DELETE"}
        for h, n, status in [
            (self.client, 3, 403),
            (self.dev, 1, 409),
            (self.dev, 3, 200),
        ]:
            r = self.c.request(
                "DELETE", self.url, headers=h, json=dict(body, expected_revision=n)
            )
            self.assertEqual(r.status_code, status)
        self.assertEqual(self.get().status_code, 404)
        with connect_db() as conn:
            for table in (
                "links",
                "reviews",
                "images",
                "versions",
                "presence",
                "receipts",
            ):
                self.assertIsNone(
                    conn.execute(
                        "SELECT 1 FROM br_workspace." + table + " WHERE project_id=%s",
                        (self.pid,),
                    ).fetchone()
                )

    def test_answer_reservation(self):
        other = str(uuid4())
        first = str(uuid4())
        body = {"session_id": first, "field": "Q1", "name": "Client"}
        self.assertEqual(self.post("/presence", body, self.client).status_code, 200)
        see = self.post("/presence", dict(body, session_id=other), self.dev).json()
        self.assertNotIn(first, str(see))
        self.assertEqual(sum(person["field"] == "Q1" for person in see["people"]), 1)
        changed = spec()
        changed["answers"]["Q1"] = amount
        self.assertEqual(self.put(changed, 1).status_code, 423)
        self.assertEqual(
            self.c.put(
                self.url,
                headers=self.client,
                json={"expected_revision": 1, "session_id": first, "content": changed},
            ).status_code,
            200,
        )
        self.assertEqual(
            self.post("/presence", dict(body, field=None), self.client).status_code, 200
        )
        self.assertEqual(self.put(spec(), 2).status_code, 200)

    def test_deny_access_preserves_locked_revision(self):
        self.approved()
        r = self.post("/request-access", dict(reason="Please add UPI"), self.client)
        self.assertEqual(r.json()["access_reason"], "Please add UPI")
        self.assertEqual(
            self.post(
                "/deny-access", dict(expected_revision=3), self.client
            ).status_code,
            403,
        )
        self.assertEqual(
            self.post("/deny-access", dict(expected_revision=3)).status_code, 200
        )
        r = self.get().json()
        self.assertTrue(r["locked"])
        self.assertIsNone(r["access_reason"])

    def test_criteria_invalidated_and_can_be_replaced(self):
        c = spec()
        c["report"]["checklist"][0]["text"] = "Book with UPI"
        result = self.put(c, 1).json()
        self.assertFalse(result["content"]["execution"]["criteria"])
        self.assertIn(
            "criteria", [i["code"] for i in self.get("/readiness").json()["blockers"]]
        )

    def test_decision_reopens_after_manual_edit(self):
        self.post("/reviews", self.answered())
        c = self.get().json()["content"]
        c["report"]["requirements"][1]["detail"] = "Budget removed"
        self.assertEqual(self.put(c, 3).status_code, 200)
        check = self.get("/readiness").json()
        self.assertEqual(check["proposals"][0]["source"], "question:Q1")
        self.assertFalse(check["ready"])
        self.assertEqual(
            self.get("/versions/2/impact/3").json()["changes"][0]["requirement_id"],
            "R2",
        )

    def test_blocked_release_on_unresolved_approval(self):
        c = spec()
        c["controls"] = {}
        self.put(c, 1)
        for h in (self.dev, self.client):
            self.assertEqual(
                self.post("/approve", dict(expected_revision=2), h).status_code, 200
            )
        self.assertFalse(self.get("/readiness").json()["ready"])
        self.assertEqual(
            self.post("/handoff", dict(expected_revision=2, label="dev")).status_code,
            409,
        )

    def test_two_answers_do_not_overwrite_same_scope(self):
        c = spec()
        c["report"]["questions"].append(
            dict(
                id="Q2",
                requirement_id="R2",
                question="Is tax included?",
                priority="medium",
            )
        )
        c["answers"] = {"Q1": amount, "Q2": "Yes"}
        self.assertEqual(self.put(c, 1).status_code, 200)

        def decide(p, n):
            return self.post(
                "/reviews",
                dict(
                    expected_revision=n,
                    source=p["source"],
                    fingerprint=p["fingerprint"],
                    outcome="accept",
                    reason="Confirmed with finance",
                    detail=p["proposed"]["detail"],
                ),
            )

        p = self.get("/readiness").json()["proposals"][0]
        self.assertEqual(decide(p, 2).status_code, 200)
        second = self.get("/readiness").json()["proposals"][0]
        self.assertIsNone(second["requirement_id"])
        self.assertEqual(decide(second, 3).status_code, 200)
        r = self.get("/readiness").json()
        self.assertEqual(len(r["decisions"]), 2)
        self.assertFalse(r["proposals"])

    def test_dependency_cycle(self):
        self.post("/reviews", self.answered())
        c = self.get().json()["content"]
        c["execution"]["dependencies"] = {"R1": ["R2"], "R2": ["R1"]}
        self.assertEqual(self.put(c, 3).status_code, 200)
        self.assertIn(
            "cycle", [b["code"] for b in self.get("/readiness").json()["blockers"]]
        )
