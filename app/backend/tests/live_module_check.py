import json
from collections import Counter
from pathlib import Path

from backend import database
from backend.ai_service import recognize

ROOT = Path(__file__).resolve().parents[3]
EXAM_ID = "2a8735abe3af414291d86eca23ccc41a"
PAGES = [ROOT / "reference" / "answer-page-1.jpg", ROOT / "reference" / "answer-page-2.jpg"]

database.init_db()
with database.connect() as db:
    exam = db.execute("SELECT * FROM exams WHERE id=?", (EXAM_ID,)).fetchone()
    if not exam:
        raise SystemExit(f"找不到真实测试试卷：{EXAM_ID}")
    questions = db.execute("SELECT * FROM questions WHERE exam_id=? ORDER BY number", (EXAM_ID,)).fetchall()

pages = [(path.read_bytes(), "image/jpeg") for path in PAGES]
results, mode = recognize(pages, questions, exam["rubric"])
by_number = {q["number"]: q for q in questions}
expected = set(by_number)
returned_numbers = []
valid_results = []
for result in results:
    try:
        number = int(result.get("number"))
    except (TypeError, ValueError, AttributeError):
        continue
    returned_numbers.append(number)
    if number in expected:
        valid_results.append(result)

counts = Counter(returned_numbers)
report = {
    "mode": mode,
    "exam": exam["name"],
    "questions": len(questions),
    "sections": dict(Counter(q["section"] for q in questions)),
    "pages": len(pages),
    "modelRequests": 1,
    "returned": len(results),
    "validReturned": len(valid_results),
    "duplicates": sorted(number for number, count in counts.items() if count > 1),
    "unexpected": sorted(set(returned_numbers) - expected),
    "missing": sorted(expected - set(returned_numbers)),
    "lowConfidence": sorted(
        int(result["number"]) for result in valid_results
        if isinstance(result.get("confidence"), (int, float)) and result["confidence"] < 0.5
    ),
    "choices": [
        {"number": result.get("number"), "answer": result.get("answer"), "confidence": result.get("confidence")}
        for result in valid_results if by_number[int(result["number"])]["type"] in {"single", "multiple"}
    ],
    "fills": [
        {"number": result.get("number"), "answer": result.get("answer"), "confidence": result.get("confidence")}
        for result in valid_results if by_number[int(result["number"])]["type"] == "fill"
    ],
    "essays": [
        {"number": result.get("number"), "answer": result.get("answer"), "confidence": result.get("confidence"), "score": result.get("score"), "feedback": result.get("feedback")}
        for result in valid_results if by_number[int(result["number"])]["type"] == "essay"
    ],
}
print(json.dumps(report, ensure_ascii=False, indent=2))
