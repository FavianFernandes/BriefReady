"""Offline regression tests. No API key, database or network needed."""
import json
import unittest
from types import SimpleNamespace as NS
from unittest.mock import patch
from fastapi.testclient import TestClient
from main import app
from portal import ProjectContent
from analyzer import AnalysisError, analyze_project

REQUEST = ("We need a modern, user-friendly food delivery website where customers can browse restaurants, "
           "view menus, add items to their cart and place orders. The website should work on mobile and "
           "desktop. We only want cash on delivery, not online payments. Our team will provide the logo "
           "and branding materials. We need the website ready by 25 January 2027, and it should be affordable "
           "and easy to manage.")


def item(quote, category="deliverable", question=None):
    return dict(title=quote, detail=quote, category=category,
                status="unclear" if question else "confirmed", evidence=quote,
                question=question, priority="medium" if question else None)


def gap(title, question):
    return dict(title=title, detail=title, category="scope", status="missing",
                evidence=None, question=question, priority=None)


def response(data):
    return NS(choices=[NS(message=NS(content=json.dumps(data)), finish_reason="stop")])


def run_case(request, rows, gaps=None, conflicts=None, api=False):
    with patch("analyzer.get_client") as factory:
        create = factory.return_value.with_options.return_value.chat.completions.create
        create.side_effect = [response({"items": rows}), response({
            "conflicts": conflicts or [], "missing_items": gaps or []})]
        if api:
            res = TestClient(app).post("/api/analyze", json={"request": request})
            assert res.status_code == 200, res.text
            ProjectContent(title="Test", report=res.json())
        else:
            res = analyze_project(request)
        assert create.call_count == 2
        return res


class CoverageTests(unittest.TestCase):
    def test_full_food_example(self):
        rows = [item("modern, user-friendly food delivery website", question="What does modern mean?"),
                *[item(x, "feature") for x in ["browse restaurants", "view menus", "add items to their cart", "place orders"]],
                item("cash on delivery, not online payments", "constraint"),
                item("mobile and desktop", "constraint"), item("25 January 2027", "timeline"),
                item("Our team will provide the logo and branding materials", "responsibility")]
        report = run_case(REQUEST, rows, api=True).json()
        self.assertEqual(report["original_request"], REQUEST)
        missing = [r["title"] for r in report["requirements"] if r["status"] == "missing"]
        self.assertEqual(missing, ["Delivery responsibility", "Delivery coverage", "Order handling", "Definition of done"])
        self.assertEqual(len(report["checklist"]), 5)
        self.assertEqual({q["requirement_id"] for q in report["questions"]}, {r["id"] for r in report["requirements"] if r["status"]!="confirmed"})
        self.assertTrue(any("deliver orders" in q["question"] for q in report["questions"]))
        for r, b in zip(report["requirements"], report["draft_brief"]):
            self.assertEqual(r["id"], b["requirement_id"])
            if r["status"] == "missing":
                self.assertIsNone(r["evidence"])
            else:
                self.assertIn(r["evidence"], REQUEST)
            if r["status"] != "confirmed":
                self.assertEqual(b["value"], "To be confirmed")

    def test_complete_delivery(self):
        s = ("Build a food delivery app. Customers place orders. Our drivers deliver within 5 km. "
             "Restaurants accept orders by email. Launch by 1 May 2027. Done when a test order arrives.")
        r = run_case(s, [item("food delivery app")])
        self.assertFalse(r.questions)

    def test_menu_and_pickup(self):
        for s in ("Create a restaurant website with a menu.", "Food delivery website for pickup only. Place orders online.",
                  "Create a website. Place orders online. No food delivery."):
            with self.subTest(s=s):
                r = run_case(s, [item("website")])
                self.assertFalse(any(i.title.startswith("Delivery responsibility") for i in r.requirements))

    def test_existing_delivery_question_and_null_priority(self):
        r = run_case(REQUEST, [item("food delivery website")],
                     [gap("Delivery partners", "Which couriers will deliver?")])
        self.assertEqual(sum(i.title in ("Delivery responsibility","Delivery partners") for i in r.requirements), 1)
        self.assertEqual(next(q.priority for q in r.questions if "couriers" in q.question), "medium")

    def test_vague_terms(self):
        r = run_case("Build a simple booking app ASAP.", [item("booking app")])
        self.assertEqual({i.evidence for i in r.requirements if i.status=="unclear"}, {"simple","ASAP"})
        self.assertFalse(any(i.status == "missing" and i.category=="timeline" for i in r.requirements))

    def test_no_optional_confirmation(self):
        s = "We need a modern website or app."
        r = run_case(s, [item("modern website or app", question="What style?")])
        self.assertFalse(r.checklist)

    def test_payment_conflict(self):
        s = "Build a registration website. Pay online. No online payments."
        c = dict(requirement_numbers=[2,3], title="Payment conflict", detail="Conflicting instructions",
                 evidence_source_ids=[2,3], question="Should payment be online?")
        r = run_case(s, [item("registration website"), item("Pay online","feature"),
                         item("No online payments","exclusion")], conflicts=[c])
        self.assertEqual(len(r.checklist), 1)
        self.assertEqual(r.questions[0].priority, "high")
        self.assertEqual(r.requirements[1].evidence, "Pay online. No online payments.")

    def test_unreported_payment_conflict(self):
        s = "Build a shop. We want online payments through UPI and credit cards. However, we do not want any online payment functionality."
        r = run_case(s,[item("Build a shop"),item("online payments through UPI","feature")])
        self.assertEqual(len(r.checklist),1)
        self.assertEqual(r.requirements[-1].status,"unclear")
        self.assertIn(r.requirements[-1].evidence,s)
        self.assertEqual(r.questions[0].priority,"high")

    def test_unrelated_request(self):
        r = run_case("Create a printed brochure.", [item("printed brochure")])
        self.assertFalse(r.questions)

    def test_reject_invented_evidence_after_bounded_retry(self):
        with patch("analyzer.get_client") as factory:
            create = factory.return_value.with_options.return_value.chat.completions.create
            create.return_value = response({"items":[item("fake")]})
            with self.assertRaises(AnalysisError):
                analyze_project("Build a bakery website.")
            self.assertEqual(create.call_count, 2)
