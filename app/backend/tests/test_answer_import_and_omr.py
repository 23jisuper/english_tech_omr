import unittest
from pathlib import Path

from backend.answer_key import parse_answer_key
from backend.omr_service import recognize_standard_choices

REFERENCE_DIR = Path(__file__).resolve().parents[3] / "reference"


@unittest.skipUnless(REFERENCE_DIR.is_dir(), "参考答案与实答题卡未提供")
class AnswerImportAndOmrTest(unittest.TestCase):
    def test_uploaded_answer_key_imports_scores_and_essay(self):
        path = REFERENCE_DIR / "答案.docx"
        result = parse_answer_key(path.read_bytes(), path.name)
        self.assertEqual(len(result["answers"]), 82)
        self.assertEqual(result["totalScore"], 120)
        self.assertEqual(result["answers"][0], {"number": 1, "answer": "A", "score": 1.0})
        self.assertEqual(result["answers"][54], {"number": 55, "answer": "A", "score": 2.0})
        self.assertEqual([item["score"] for item in result["answers"][-5:]], [1.0] * 5)
        self.assertIn("My Warm Home", result["essayAnswer"])
        self.assertEqual(result["essayScore"], 15)

    def test_standard_answer_sheet_reads_all_choice_rows(self):
        numbers = list(range(1, 16)) + list(range(21, 44)) + list(range(55, 83))
        questions = [{"number": number, "type": "single"} for number in numbers]
        content = (REFERENCE_DIR / "answer-page-1.jpg").read_bytes()
        results = recognize_standard_choices([(content, "image/jpeg")], questions)
        self.assertEqual(len(results), 66)
        self.assertTrue(all(result["confidence"] >= .85 for result in results.values()))
        expected = {
            1: "B", 5: "D", 6: "A", 15: "C", 21: "B", 30: "A",
            41: "D", 55: "C", 62: "A", 67: "B", 71: "C", 72: "A",
            73: "B", 75: "E", 77: "F", 78: "D", 79: "B", 80: "A",
            81: "E", 82: "C",
        }
        self.assertEqual({number: results[number]["answer"] for number in expected}, expected)


if __name__ == "__main__":
    unittest.main()
