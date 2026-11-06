import re


def normalize_text(value):
    return re.sub(r"\s+", " ", str(value or "").strip()).casefold()


def normalize_multiple(value):
    letters = re.findall(r"[A-Za-z]", str(value or ""))
    return "".join(sorted(set(letter.upper() for letter in letters)))


def grade_objective(question, student_answer):
    kind = question["type"]
    if not normalize_text(student_answer):
        return 0.0, "未识别到答案，请人工核对。"
    if kind == "multiple":
        matched = normalize_multiple(student_answer) == normalize_multiple(question["correct_answer"])
    else:
        accepted = [question["correct_answer"], *question["alternatives"]]
        matched = normalize_text(student_answer) in {normalize_text(item) for item in accepted}
    if matched:
        return float(question["score"]), "答案正确。"
    return 0.0, "与标准答案不一致，请核对识别结果。"


def clamp_essay_score(value, maximum):
    try:
        score = float(value)
    except (TypeError, ValueError):
        score = 0.0
    return round(max(0.0, min(float(maximum), score)), 2)
