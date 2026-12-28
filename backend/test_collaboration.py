import unittest, os
from io import BytesIO
from uuid import uuid4
from fastapi.testclient import TestClient
from fastapi import HTTPException
from PIL import Image
from main import app
from collaboration import prepare, differences
from test_portal import demo_content
from database import initialize_database, connect_db


def ready_fixture():
    c=demo_content()
    c["execution"]={"criteria":{"D1":"Booking succeeds."}}
    c["report"]["questions"][0]["priority"]="medium"
    return c


def png():
    buf = BytesIO()
    Image.new("RGBA", (1600, 80), (255, 0, 0, 120)).save(buf, "PNG")
    return buf.getvalue()


class Local(unittest.TestCase):
    def test_image(self):
        img = Image.open(BytesIO(prepare(png())))
        self.assertEqual((img.format, img.width, img.mode), ("WEBP", 1440, "RGBA"))
        with self.assertRaises(HTTPException):
            prepare(b"not an image")

    def test_compare(self):
        self.assertEqual(
            list(differences([{"id": "Q", "a": 1}], [{"id": "Q", "a": 2}]))[0]["path"],
            ("Q", "a"),
        )

    def test_auth(self):
        with TestClient(app) as c:
            self.assertEqual(
                c.get(f"/api/projects/{uuid4()}/versions").status_code, 401
            )
            self.assertEqual(c.get("/openapi.json").status_code, 200)


@unittest.skipUnless(os.getenv("BRIEFREADY_RUN_DB_TESTS") == "1", "Use a test database")
class Workspace(unittest.TestCase):
    def setUp(self):
        initialize_database()
        self.c = TestClient(app)
        self.addCleanup(self.c.close)
        self.url, self.dev, self.client = self.create()

    def create(self):
        result = self.c.post("/api/projects", json={"content": ready_fixture()})
        self.assertEqual(result.status_code, 201)
        d = result.json()
        pid = d["project"]["id"]
        self.addCleanup(self.remove, pid)
        return (
            "/api/projects/" + pid,
            *(
                {"Authorization": "Bearer " + d[k + "_token"]}
                for k in ("owner", "client")
            ),
        )

    def remove(self, pid):
        with connect_db() as conn:
            conn.execute("DELETE FROM briefready_projects WHERE id=%s", (pid,))

    def upload(self):
        return self.c.post(
            self.url + "/images?expected_revision=1&label=Logo",
            headers={**self.client, "Content-Type": "image/png"},
            content=png(),
        )

    def test_history(self):
        r = self.upload()
        self.assertEqual(r.status_code, 201, r.text[:150])
        self.assertEqual(self.upload().status_code, 409)

        def post(path, h, rev):
            return self.c.post(
                self.url + path, headers=h, json={"expected_revision": rev}
            )

        self.assertTrue(post("/approve", self.dev, 2).json()["developer_approved"])
        self.assertTrue(post("/approve", self.client, 2).json()["locked"])
        self.assertEqual(self.upload().status_code, 423)
        path = "/versions/1/restore"
        self.assertEqual(post(path, self.dev, 2).status_code, 423)
        self.assertEqual(post("/reopen", self.dev, 2).json()["revision"], 3)
        self.assertEqual(post(path, self.client, 3).status_code, 403)
        self.assertEqual(post(path, self.dev, 2).status_code, 409)
        self.assertEqual(post(path, self.dev, 3).json()["revision"], 4)
        initialize_database()
        history = self.c.get(self.url + "/versions", headers=self.dev).json()
        self.assertEqual([x["revision"] for x in history], [4, 3, 2, 1])
        self.assertTrue(history[2]["locked"])
        self.assertEqual(
            self.c.get(self.url + "/versions/1/compare/4", headers=self.dev).json(), []
        )
        diff = self.c.get(self.url + "/versions/1/compare/2", headers=self.dev).json()
        self.assertEqual(diff[0]["new"]["label"], "Logo")

    def test_scope(self):
        d = self.upload().json()["content"]
        asset = d["references"][-1]["value"][6:]
        path = "/images/" + asset
        self.assertEqual(
            self.c.get(self.url + path, headers=self.dev).headers["content-type"],
            "image/webp",
        )
        other, dev, _ = self.create()
        self.assertEqual(self.c.get(other + path, headers=dev).status_code, 404)
        self.assertEqual(
            self.c.put(
                other, headers=dev, json={"expected_revision": 1, "content": d}
            ).status_code,
            422,
        )
        self.assertEqual(
            self.c.post("/api/projects", json={"content": d}).status_code, 422
        )

    def test_inbox(self):
        self.upload()
        path = self.url + "/notifications"
        events = self.c.get(path, headers=self.dev).json()
        self.assertEqual([e["action"] for e in events], ["image_added"])
        self.assertEqual(
            self.c.post(
                path + "/read", headers=self.dev, json={"through": events[0]["id"]}
            ).json()["unread"],
            0,
        )
        self.assertEqual(self.c.get(path, headers=self.dev).json(), [])
        self.assertEqual(len(self.c.get(path, headers=self.client).json()), 1)

    def test_presence(self):
        def visit(h):
            return self.c.post(
                self.url + "/presence",
                headers=h,
                json={"session_id": str(uuid4()), "name": "Sam", "field": "Q1"},
            ).json()

        visit(self.dev)
        self.assertEqual(len(visit(self.client)["people"]), 2)
        with connect_db() as conn:
            conn.execute(
                "UPDATE br_workspace.presence SET seen=NOW()-interval '1 minute' WHERE project_id=%s",
                (self.url.split("/")[-1],),
            )
        result = visit(self.dev)
        self.assertEqual(len(result["people"]), 1)
        self.assertEqual(result["revision"], 1)
