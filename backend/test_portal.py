"""Run unit checks and, with BRIEFREADY_RUN_DB_TESTS=1, real PostgreSQL API checks.

Database tests create synthetic projects and delete only their own project IDs.
They require DATABASE_URL; do not point them at a production customer database.
"""
import copy
import os
import unittest
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from database import connect_db, initialize_database
from portal import ProjectContent, changed_sections, project_role, router, token_hash


def review_answers(client,path,owner,rev,count):
    for i in range(count):
        p=client.get(path+"/readiness",headers=owner).json()["proposals"][0]
        reviewed=client.post(path+"/reviews",headers=owner,json=dict(
            expected_revision=rev+i,source=p["source"],fingerprint=p["fingerprint"],
            outcome="accept",reason="Reviewed this as a separate design decision.",
            detail=p["proposed"]["detail"],category="design",requirement_id=""))
        assert reviewed.status_code==200, reviewed.text
    return reviewed.json()["content"]

def demo_content():
    return {
        "title": "Demo salon",
        "report": {
            "original_request": "Build an appointment booking site.",
            "requirements": [
                {"id": "R1", "category": "deliverable", "title": "Booking website",
                 "detail": "Booking site", "status": "confirmed",
                 "evidence": "appointment booking site"}
            ],
            "draft_brief": [
                {"label": "Scope", "value": "Booking site", "status": "confirmed",
                 "requirement_id": "R1"}
            ],
            "checklist": [{"id": "D1", "text": "Booking site", "requirement_id": "R1", "checked": False}],
            "questions": [{"id": "Q1", "question": "Who provides content?", "priority": "high", "requirement_id": "R1"}],
        },
        "answers": {},
        "polls": [{"id": "P1", "question": "Choose a style", "options": ["Classic", "Minimal"], "selected_option": None}],
        "references": [{"id": "V1", "kind": "color", "label": "Primary", "value": "#114455"}],
    }


class PortalUnitTests(unittest.TestCase):

    def test_content_validation(self):
        ProjectContent.model_validate(demo_content())

    def test_invented_quotation_rejected(self):
        content = demo_content()
        content["report"]["requirements"][0]["evidence"] = "Invented quote"
        with self.assertRaises(ValidationError):
            ProjectContent.model_validate(content)

    def test_bad_reference_rejected(self):
        content = demo_content()
        content["references"][0] = {
            "id": "V1", "kind": "website", "label": "Unsafe", "value": "javascript:alert(1)"}
        with self.assertRaises(ValidationError):
            ProjectContent.model_validate(content)

    def test_invalid_poll_vote_rejected(self):
        content = demo_content()
        content["polls"][0]["selected_option"] = "Not an option"
        with self.assertRaises(ValidationError):
            ProjectContent.model_validate(content)

    def test_role_is_derived_from_token(self):
        row = {"owner_token_hash": token_hash("owner"), "client_token_hash": token_hash("client")}
        self.assertEqual(project_role(row, "owner"), "developer")
        self.assertEqual(project_role(row, "client"), "client")
        self.assertIsNone(project_role(row, "unknown"))

    def test_change_labels(self):
        before = demo_content()
        after = copy.deepcopy(before)
        after["answers"]["Q1"] = "Client"
        after["polls"][0]["selected_option"] = "Minimal"
        self.assertIn("Answer to Q1 updated", changed_sections(before, after))
        self.assertIn("Poll P1 updated", changed_sections(before, after))


@unittest.skipUnless(os.getenv("BRIEFREADY_RUN_DB_TESTS") == "1", "Database tests are opt-in")
class PortalDatabaseTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        initialize_database()
        app = FastAPI()
        from release import router as reviews
        app.include_router(reviews)
        app.include_router(router)
        cls.client = TestClient(app)

    def setUp(self):
        self.project_ids = []

    def tearDown(self):
        with connect_db() as conn:
            for project_id in self.project_ids:
                conn.execute("DELETE FROM briefready_projects WHERE id = %s", (UUID(project_id),))

    def create(self):
        response = self.client.post("/api/projects", json={"content": dict(demo_content(),execution={"criteria":{"D1":"Booking succeeds."}})})
        self.assertEqual(response.status_code, 201, response.text)
        data = response.json()
        pid = data["project"]["id"]
        self.project_ids.append(pid)
        self.assertNotEqual(data["owner_token"], data["client_token"])
        return "/api/projects/" + pid, {"Authorization": "Bearer " + data["owner_token"]}, {"Authorization": "Bearer " + data["client_token"]}

    def test_complete_client_workflow(self):
        path, owner, guest = self.create()
        with connect_db() as conn:
            row = conn.execute("SELECT owner_token_hash, client_token_hash FROM briefready_projects WHERE id = %s",
                               (UUID(path.rsplit("/", 1)[1]),)).fetchone()
        self.assertEqual(row["owner_token_hash"], token_hash(owner["Authorization"].split()[1]))
        self.assertNotEqual(row["owner_token_hash"], owner["Authorization"].split()[1])

        self.assertEqual(self.client.get(path).status_code, 401)
        _, other_owner, _ = self.create()
        self.assertEqual(self.client.get(path, headers=other_owner).status_code, 404)
        view = self.client.get(path, headers=guest).json()
        self.assertEqual(view["role"], "client")
        self.assertNotIn("owner_token_hash", view)
        self.assertNotIn("client_token", view)

        content = view["content"]
        content["answers"]["Q1"] = "The client will supply photos."
        content["polls"][0]["selected_option"] = "Minimal"
        payload = {"expected_revision": 1, "content": content}
        update = self.client.put(path, headers=guest, json=payload)
        self.assertEqual(update.status_code, 200, update.text)
        self.assertEqual(update.json()["revision"], 2)
        saved = self.client.get(path, headers=owner).json()
        self.assertEqual(saved["content"]["answers"]["Q1"], "The client will supply photos.")
        activity = self.client.get(path + "/activity", headers=owner).json()
        last = activity["events"][-1]
        self.assertEqual(last["actor"], "client")
        self.assertIn("Answer to Q1 updated", last["changes"])
        self.assertIn("Poll P1 updated", last["changes"])
        self.assertEqual(self.client.get(path + "/activity?after=" + str(last["id"]), headers=owner).json()["events"], [])

        self.assertEqual(self.client.put(path, headers=owner, json=payload).status_code, 409)
        self.assertEqual(self.client.post(path + "/approve", headers=owner, json={"expected_revision": 1}).status_code, 409)

        content=review_answers(self.client,path,owner,2,2)
        approved = self.client.post(path + "/approve", headers=owner, json={"expected_revision": 4})
        self.assertEqual(approved.status_code, 200, approved.text)
        self.assertTrue(approved.json()["developer_approved"])
        content["answers"]["Q1"] = "Updated client answer"
        changed = self.client.put(path, headers=guest, json={"expected_revision": 4, "content": content})
        self.assertEqual(changed.status_code, 200, changed.text)
        self.assertEqual(changed.json()["revision"], 5)
        self.assertFalse(changed.json()["developer_approved"])
        content=review_answers(self.client,path,owner,5,1)

        self.assertEqual(self.client.post(path + "/approve", headers=owner, json={"expected_revision": 6}).status_code, 200)
        locked = self.client.post(path + "/approve", headers=guest, json={"expected_revision": 6})
        self.assertEqual(locked.status_code, 200, locked.text)
        self.assertTrue(locked.json()["locked"])
        for headers in (owner, guest):
            self.assertEqual(self.client.put(path, headers=headers, json={"expected_revision": 6, "content": content}).status_code, 423)

        denied = self.client.post(path + "/reopen", headers=guest, json={"expected_revision": 6})
        self.assertEqual(denied.status_code, 403)
        req = self.client.post(path + "/request-access", headers=guest)
        self.assertTrue(req.json()["access_requested"])
        reopen = self.client.post(path + "/reopen", headers=owner, json={"expected_revision": 6})
        self.assertEqual(reopen.status_code, 200, reopen.text)
        self.assertEqual(reopen.json()["revision"], 7)
        self.assertFalse(reopen.json()["locked"])
        self.assertFalse(reopen.json()["access_requested"])
        self.assertTrue(self.client.get(path, headers=guest).json()["can_edit"])

    def test_expired_guest_access(self):
        path, owner, guest = self.create()
        with connect_db() as conn:
            conn.execute("UPDATE briefready_projects SET edit_deadline = %s WHERE id = %s",
                         (datetime.now(timezone.utc)-timedelta(minutes=1), UUID(path.rsplit("/", 1)[1])))
        self.assertFalse(self.client.get(path, headers=guest).json()["can_edit"])
        self.assertTrue(self.client.get(path, headers=owner).json()["can_edit"])
        response = self.client.put(path, headers=guest, json={"expected_revision": 1, "content": demo_content()})
        self.assertEqual(response.status_code, 423)
        response = self.client.post(path + "/request-access", headers=guest)
        self.assertTrue(response.json()["access_requested"])
        response = self.client.post(path + "/reopen", headers=owner,
                                    json={"expected_revision": 1, "edit_deadline": (datetime.now(timezone.utc)+timedelta(days=1)).isoformat()})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertTrue(self.client.get(path, headers=guest).json()["can_edit"])

    def test_original_request_cannot_be_rewritten(self):
        path, owner, _ = self.create()
        content = demo_content()
        content["report"]["original_request"] = "Different appointment booking site."
        response = self.client.put(path, headers=owner, json={"expected_revision": 1, "content": content})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(self.client.get(path, headers=owner).json()["content"]["report"]["original_request"],
                         "Build an appointment booking site.")


if __name__ == "__main__":
    unittest.main()
