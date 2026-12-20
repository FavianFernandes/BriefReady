import unittest
from unittest.mock import patch

from analyzer import (
    ExtractedItem,
    ExtractionResult,
    AnalysisError,
    validate_extraction,
    analyze_project
)


ORIGINAL_REQUEST = (
    "Build a simple Android food delivery app. "
    "No online payments."
)


def make_item(**changes):

    data = {
        "category": "deliverable",
        "title": "Android food delivery app",
        "detail": "Build an Android food delivery app.",
        "status": "confirmed",
        "evidence": "Android food delivery app",
        "question": None,
        "priority": None
    }

    data.update(changes)

    return ExtractedItem(**data)


class BriefReadyTests(unittest.TestCase):

    def test_valid_evidence(self):

        result = ExtractionResult(
            items=[make_item()]
        )

        validate_extraction(
            result,
            ORIGINAL_REQUEST
        )

    def test_fake_evidence_rejected(self):

        result = ExtractionResult(
            items=[
                make_item(
                    evidence="Online credit card payments"
                )
            ]
        )

        with self.assertRaises(AnalysisError):

            validate_extraction(
                result,
                ORIGINAL_REQUEST
            )

    def test_missing_item_with_evidence_rejected(self):

        result = ExtractionResult(
            items=[
                make_item(
                    status="missing",
                    evidence="Android food delivery app",
                    question="Who handles delivery?",
                    priority="high"
                )
            ]
        )

        with self.assertRaises(AnalysisError):

            validate_extraction(
                result,
                ORIGINAL_REQUEST
            )

    def test_unclear_item_requires_question(self):

        result = ExtractionResult(
            items=[
                make_item(
                    status="unclear",
                    evidence="simple",
                    question=None,
                    priority="medium"
                )
            ]
        )

        with self.assertRaises(AnalysisError):

            validate_extraction(
                result,
                ORIGINAL_REQUEST
            )

    def test_confirmed_item_cannot_have_question(self):

        result = ExtractionResult(
            items=[
                make_item(
                    question="Which platform?",
                    priority="high"
                )
            ]
        )

        with self.assertRaises(AnalysisError):

            validate_extraction(
                result,
                ORIGINAL_REQUEST
            )

    def test_wrong_analysis_pass_rejected(self):

        result = ExtractionResult(
            items=[make_item()]
        )

        with self.assertRaises(AnalysisError):

            validate_extraction(
                result,
                ORIGINAL_REQUEST,
                allowed_statuses={"missing"}
            )

    def test_report_generation(self):

        result = ExtractionResult(
            items=[
                make_item(),

                make_item(
                    category="exclusion",
                    title="Online payments",
                    detail="No online payments.",
                    evidence="No online payments."
                ),

                make_item(
                    category="design",
                    title="Simple design",
                    detail="Meaning of simple is unclear.",
                    status="unclear",
                    evidence="simple",
                    question="What does simple mean?",
                    priority="medium"
                ),

                make_item(
                    category="responsibility",
                    title="Delivery responsibility",
                    detail="Delivery partner is unspecified.",
                    status="missing",
                    evidence=None,
                    question="Who will deliver the orders?",
                    priority="high"
                )
            ]
        )

        validate_extraction(
            result,
            ORIGINAL_REQUEST
        )

        with patch(
            "analyzer.extract_requirements",
            return_value=result
        ):

            report = analyze_project(
                ORIGINAL_REQUEST
            )

        # Original request must remain unchanged.

        self.assertEqual(
            report.original_request,
            ORIGINAL_REQUEST
        )

        # Only the confirmed deliverable enters
        # the implementation checklist.

        self.assertEqual(
            len(report.checklist),
            1
        )

        # Unresolved brief fields remain unconfirmed.

        self.assertEqual(
            report.draft_brief[2].value,
            "To be confirmed"
        )

        self.assertEqual(
            report.draft_brief[3].value,
            "To be confirmed"
        )

        # High-priority questions appear first.

        self.assertEqual(
            report.questions[0].priority,
            "high"
        )

        # The checklist references its requirement.

        self.assertEqual(
            report.checklist[0].requirement_id,
            "R1"
        )


if __name__ == "__main__":
    unittest.main()