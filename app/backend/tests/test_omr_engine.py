import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw

from backend.main import app
from backend.omr import recognize_choice_sheet
from backend.omr.classifier import classify_question
from backend.omr.geometry import TemplateGeometry
from backend.omr.models import BubbleFeature
from backend.omr.template import QUESTIONS

REFERENCE_DIR = Path(__file__).resolve().parents[3] / "reference"
TEMPLATE_PREVIEW = REFERENCE_DIR / "template-preview" / "page-001.png"
QUESTION_NUMBERS = list(range(1, 16)) + list(range(21, 44)) + list(range(55, 83))
EXPECTED_ANSWERS = {
    1: "B", 5: "D", 6: "A", 15: "C", 21: "B", 30: "A",
    41: "D", 55: "C", 62: "A", 67: "B", 71: "C", 72: "A",
    73: "B", 75: "E", 77: "F", 78: "D", 79: "B", 80: "A",
    81: "E", 82: "C",
}


def feature(option, score):
    return BubbleFeature(option, (0, 0, 20, 12), score, score, 80 * score, score, "marked" if score >= .5 else "unmarked")


@unittest.skipUnless((REFERENCE_DIR / "answer-page-1.jpg").is_file(), "真实答题卡样本未提供")
class FixedTemplateOmrTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.content = (REFERENCE_DIR / "answer-page-1.jpg").read_bytes()
        cls.questions = [{"number": number, "type": "single"} for number in QUESTION_NUMBERS]

    def test_reference_sheet_returns_all_rows_and_matches_sample_ground_truth(self):
        # 目前只对图中人工确认的 20 个关键题做真值断言，避免把标准答案误当学生答案。
        result = recognize_choice_sheet(self.content, self.questions)
        self.assertEqual(result["summary"]["total"], 66)
        self.assertEqual(result["summary"]["answered"], 66)
        self.assertEqual(result["summary"]["reviewRequired"], 0)
        self.assertGreaterEqual(result["summary"]["averageConfidence"], .95)
        by_number = {item["number"]: item for item in result["results"]}
        self.assertEqual(
            {number: by_number[number]["answer"] for number in EXPECTED_ANSWERS},
            EXPECTED_ANSWERS,
        )

    def test_annotation_like_second_option_does_not_become_multiple(self):
        result = recognize_choice_sheet(self.content, [{"number": 73, "type": "single"}])
        question = result["results"][0]
        self.assertEqual(question["answer"], "B")
        self.assertEqual(question["status"], "answered")
        self.assertGreaterEqual(question["confidence"], .95)

    def test_slight_rotation_keeps_template_alignment(self):
        image = Image.open(BytesIO(self.content)).convert("RGB").rotate(2, expand=True, fillcolor="white")
        buffer = BytesIO()
        image.save(buffer, format="JPEG", quality=95)
        result = recognize_choice_sheet(buffer.getvalue(), [{"number": 1, "type": "single"}, {"number": 82, "type": "single"}])
        self.assertEqual([item["answer"] for item in result["results"]], ["B", "C"])
        self.assertTrue(all(item["confidence"] >= .95 for item in result["results"]))

    def test_debug_overlay_is_returned(self):
        result = recognize_choice_sheet(self.content, self.questions[:3], include_debug=True)
        self.assertTrue(result["debugImage"].startswith("data:image/jpeg;base64,"))

    def test_api_returns_results_without_touching_grading_flow(self):
        client = TestClient(app)
        with patch("backend.main.omr_lab_enabled", return_value=True):
            response = client.post(
                "/api/omr/test",
                files={"file": ("answer-page-1.jpg", self.content, "image/jpeg")},
                data={"question_numbers": "1-5,73,82", "question_type": "single"},
            )
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["summary"]["total"], 7)
        self.assertEqual(body["summary"]["reviewRequired"], 0)
        self.assertIn("debugImage", body)


@unittest.skipUnless(TEMPLATE_PREVIEW.is_file(), "标准答题卡模板预览图未提供")
class StandardTemplateTest(unittest.TestCase):
    """标准模板 + 学生纯黑填涂是真实场景，红绿批改扫描件不作依据。"""

    @classmethod
    def setUpClass(cls):
        cls.content = TEMPLATE_PREVIEW.read_bytes()
        cls.questions = [{"number": number, "type": "single"} for number in QUESTION_NUMBERS]

    def test_blank_template_is_all_blank_without_review(self):
        result = recognize_choice_sheet(self.content, self.questions)
        summary = result["summary"]
        self.assertEqual(summary["total"], 66)
        self.assertEqual(summary["answered"], 0)
        self.assertEqual(summary["blank"], 66)
        self.assertEqual(summary["multiple"], 0)
        self.assertEqual(summary["ambiguous"], 0)
        self.assertEqual(summary["missing"], 0)
        self.assertEqual(summary["reviewRequired"], 0)
        self.assertGreaterEqual(summary["averageConfidence"], .85)

    def test_pure_black_fills_are_recognized_with_high_confidence(self):
        targets = {1: "B", 5: "D", 30: "A", 73: "B", 82: "C"}
        image = Image.open(BytesIO(self.content)).convert("RGB")
        geometry = TemplateGeometry(image.convert("L"))
        draw = ImageDraw.Draw(image)
        for number, option in targets.items():
            question = QUESTIONS[number]
            bubble = next(b for b in question.bubbles if b.option == option)
            draw.rectangle(geometry.box(bubble.x, bubble.y, bubble.width, bubble.height), fill=(0, 0, 0))
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        result = recognize_choice_sheet(buffer.getvalue(), self.questions)
        by_number = {item["number"]: item for item in result["results"]}
        self.assertEqual(result["summary"]["answered"], len(targets))
        self.assertEqual(result["summary"]["reviewRequired"], 0)
        for number, option in targets.items():
            item = by_number[number]
            self.assertEqual(item["answer"], option)
            self.assertEqual(item["status"], "answered")
            self.assertGreaterEqual(item["confidence"], .95)


class ChoiceClassifierBoundaryTest(unittest.TestCase):
    def test_blank_when_no_option_separates_from_row(self):
        result = classify_question(1, "single", [feature("A", .10), feature("B", .08), feature("C", .07), feature("D", .06)])
        self.assertEqual(result.status, "blank")
        self.assertEqual(result.answer, "")
        self.assertGreaterEqual(result.confidence, .75)

    def test_single_with_two_strong_marks_is_multiple(self):
        result = classify_question(2, "single", [feature("A", .88), feature("B", .80), feature("C", .04), feature("D", .03)])
        self.assertEqual(result.status, "multiple")
        self.assertEqual(result.answer, "AB")
        self.assertLess(result.confidence, .5)

    def test_close_single_choice_is_ambiguous(self):
        result = classify_question(3, "single", [feature("A", .58), feature("B", .49), feature("C", .04), feature("D", .03)])
        self.assertEqual(result.status, "ambiguous")
        self.assertEqual(result.answer, "A")
        self.assertLess(result.confidence, .85)

    def test_multiple_keeps_all_clear_marks(self):
        result = classify_question(4, "multiple", [feature("A", .90), feature("B", .10), feature("C", .82), feature("D", .08)])
        self.assertEqual(result.status, "answered")
        self.assertEqual(result.answer, "AC")
        self.assertGreaterEqual(result.confidence, .9)


if __name__ == "__main__":
    unittest.main()
