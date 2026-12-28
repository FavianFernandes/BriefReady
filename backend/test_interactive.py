import os
import unittest
from copy import deepcopy
from uuid import UUID
from fastapi.testclient import TestClient
from pydantic import ValidationError
from main import app
from portal import ProjectContent
from database import connect_db, initialize_database
from test_portal import demo_content


def example(kind, value, options=()):
    data=demo_content()
    data["references"] += [
        dict(id="V2",kind="color",label="Second",value="#ff0044"),
        dict(id="F1",kind="font",label="First",value="Arial"),
        dict(id="F2",kind="font",label="Second",value="Verdana"),
        *[dict(id=k+str(i),kind=k,label=str(i),value=f"https://example.org/{i}")
          for k in ("image","website") for i in (1,2)]
    ]
    data["controls"]={"Q1":{"type":kind,"options":list(options)}}
    data["answers"]={"Q1":value}
    return data


class InputTests(unittest.TestCase):
    def test_accept(self):
        for args in [
            ("text","Yes"), ("date","2028-02-29"), ("yes_no","no"),
            ("budget",'{"currency":"INR","min":"0","max":"100.25"}'),
            ("locations",'["Hubballi","Bengaluru"]'), ("color","#ABC034"),
            ("single","B",["A","B"]), ("multiple",'["A","B"]',["A","B"]),
            ("image","image1",["image1","image2"]), ("website","website1",["website1","website2"]),
            ("palette","V1",["V1","V2"]), ("font","F2",["F1","F2"]), ("image_reference","image1")]:
            with self.subTest(args=args):
                ProjectContent.model_validate(example(*args))

    def test_reject(self):
        for args in [
            ("date","2027-02-29"),("date","20270228"),("yes_no","perhaps"),
            ("budget",'{"currency":"INR","min":"300","max":"200"}'),
            ("budget",'{"currency":"INR","min":"-1","max":"200"}'),
            ("budget",'{"currency":"INR","min":"NaN","max":"200"}'),
            ("budget","[]"),("locations",'["a","A"]'),("locations","[]"),
            ("multiple",'["A","B"]',["A","C"]), ("single","A",["A","a"]),
            ("color","red"), ("image","V1",["V1","V2"]), ("image_reference","F1"),
            ("text"," "), ("image","image1",["image1","unknown"])]:
            with self.subTest(args=args),self.assertRaises(ValidationError):
                ProjectContent.model_validate(example(*args))

    def test_orphan(self):
        data=example("text","x")
        data["controls"]["Q2"]={"type":"date"}
        with self.assertRaises(ValidationError):
            ProjectContent.model_validate(data)

    def test_suggestions(self):
        qs=["What is your budget?","When should we launch?","Which locations?",
            "Which design style?","Which features?","Do you need UPI?","Explain details"]
        r=TestClient(app).post("/api/questions/suggest",json=[
            dict(id=str(i),question=q) for i,q in enumerate(qs)])
        self.assertEqual(r.status_code,200,r.text)
        self.assertEqual([x["type"] for x in r.json()],
            ["budget","date","locations","image","multiple","yes_no","text"])
        self.assertTrue(r.json()[3]["needs_options"])


@unittest.skipUnless(os.getenv("BRIEFREADY_RUN_DB_TESTS")=="1","Use a test database")
class DecisionDatabaseTests(unittest.TestCase):
    def test_shared_decision(self):
        initialize_database()
        c=TestClient(app)
        d=example("image","image1",["image1","image2"])
        d["answers"]={}
        d["controls"]["Q1"]["required"]=True
        d["report"]["questions"][0]["question"]="Choose a layout"
        d["execution"]={"criteria":{"D1":"Booking succeeds."}}
        created=c.post("/api/projects",json={"content":d})
        self.assertEqual(created.status_code,201,created.text)
        info=created.json()
        pid=info["project"]["id"]
        self.addCleanup(self.remove,pid)
        url="/api/projects/"+pid
        dev,client=[{"Authorization":"Bearer "+info[k+"_token"]} for k in ("owner","client")]
        def put(body,header=client,rev=1):
            return c.put(url,headers=header,json={"expected_revision":rev,"content":body})
        def approve(header,rev):
            return c.post(url+"/approve",headers=header,json={"expected_revision":rev})
        self.assertEqual(approve(dev,1).status_code,422)
        older=deepcopy(d)
        del older["controls"]
        self.assertEqual(put(older,dev).status_code,409)
        edited=deepcopy(d)
        edited["controls"]["Q1"]["required"]=False
        self.assertEqual(put(edited).status_code,403)
        d["answers"]["Q1"]="image2"
        self.assertEqual(put(d).status_code,200)
        self.assertEqual(put(d).status_code,409)
        view=c.get(url,headers=dev).json()
        self.assertEqual(view["content"]["answers"]["Q1"],"image2")
        from test_portal import review_answers
        self.assertEqual(approve(dev,2).status_code,409)
        review_answers(c,url,dev,2,1)
        self.assertTrue(approve(dev,3).json()["developer_approved"])
        self.assertTrue(approve(client,3).json()["locked"])
        self.assertEqual(put(d,client,3).status_code,423)

    def remove(self,pid):
        with connect_db() as conn:
            conn.execute("DELETE FROM briefready_projects WHERE id=%s",(UUID(pid),))


class GuardTests(unittest.TestCase):
    def test_api_guards(self):
        from unittest.mock import patch
        from uuid import uuid4
        d=example("image","image1",["image1","image2"])
        d["answers"]={}
        d["controls"]["Q1"]["required"]=True
        row=dict(content=d,revision=1, locked=False, edit_deadline=None,
                 developer_approved_revision=None,client_approved_revision=None)
        c=TestClient(app)
        url="/api/projects/"+str(uuid4())
        headers={"Authorization":"Bearer "+"a"*43}
        with patch("portal.db_transaction"), patch("portal.get_project_row",return_value=(row,"client")):
            def send(body):
                return c.put(url,json={"content":body,"expected_revision":1},headers=headers)
            r=c.post(url+"/approve",headers=headers,json={"expected_revision":1})
            self.assertEqual(r.status_code,422)
            self.assertEqual(r.json()["detail"]["questions"],["Q1"])
            new=deepcopy(d)
            del new["controls"]
            self.assertEqual(send(new).status_code,409)
            new=deepcopy(d)
            new["controls"]["Q1"]["required"]=False
            self.assertEqual(send(new).status_code,403)
            new=deepcopy(d)
            new["references"][4]["value"]="https://example.org/new"
            self.assertEqual(send(new).status_code,403)
            row["locked"]=True
            self.assertEqual(send(d).status_code,423)
