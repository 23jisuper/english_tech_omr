import re
import zipfile
from io import BytesIO
from xml.etree import ElementTree

QUESTION_MARKER = re.compile(r"(?<!\d)(\d{1,3})\s*[．.、]\s*")
SECTION_HEADING = re.compile(r"^(?:[一二三四五六七八九十]+\s*[、.．]|听力测试|补全对话|书面表达)")
SCORE_PATTERN = re.compile(r"每小题\s*(\d+(?:\.\d+)?)\s*分")
TOTAL_SCORE_PATTERN = re.compile(r"[（(]\s*(\d+(?:\.\d+)?)\s*分\s*[）)]")
ESSAY_HEADING = re.compile(r"(?:六|第六部分)\s*[、.．]?\s*书面表达")


def _docx_paragraphs(content):
    try:
        with zipfile.ZipFile(BytesIO(content)) as archive:
            xml = archive.read("word/document.xml")
    except (zipfile.BadZipFile, KeyError) as exc:
        raise ValueError("答案文件不是有效的 DOCX 文档") from exc
    root = ElementTree.fromstring(xml)
    namespace = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    paragraphs = []
    for paragraph in root.findall(".//w:p", namespace):
        text = "".join(node.text or "" for node in paragraph.findall(".//w:t", namespace))
        if text.strip():
            paragraphs.append(text.strip())
    return paragraphs


def _text_paragraphs(content):
    for encoding in ("utf-8-sig", "gb18030"):
        try:
            text = content.decode(encoding)
            return [line.strip() for line in text.splitlines() if line.strip()]
        except UnicodeDecodeError:
            continue
    raise ValueError("TXT 答案文件需使用 UTF-8 或 GBK 编码")


def read_paragraphs(content, filename):
    extension = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if extension == "docx":
        return _docx_paragraphs(content)
    if extension == "txt":
        return _text_paragraphs(content)
    raise ValueError("仅支持 DOCX 或 TXT 答案文件")


def _clean_answer(raw):
    raw = raw.strip().strip(";；")
    compact = re.sub(r"[\s,，、/]+", "", raw).upper()
    if compact and re.fullmatch(r"[A-G]+", compact):
        return compact
    return re.sub(r"\s+", " ", raw).strip()


def _suggested_name(paragraphs):
    title = []
    for paragraph in paragraphs[:4]:
        if "参考答案" in paragraph:
            break
        title.append(paragraph.strip())
        if len("".join(title)) >= 60:
            break
    return "".join(title)[:120]


def parse_answer_key(content, filename):
    paragraphs = read_paragraphs(content, filename)
    if not paragraphs:
        raise ValueError("答案文件中没有可读取的文字")

    essay_start = next((index for index, text in enumerate(paragraphs) if ESSAY_HEADING.search(text)), None)
    transcript_start = next((index for index, text in enumerate(paragraphs) if "听力原文" in text), len(paragraphs))
    objective_end = essay_start if essay_start is not None else transcript_start
    objective_paragraphs = paragraphs[:objective_end]

    sections = []
    current_section = None
    answers = {}
    ordered_entries = []
    per_question_score = None

    for paragraph in objective_paragraphs:
        if SECTION_HEADING.match(paragraph):
            total_match = TOTAL_SCORE_PATTERN.search(paragraph)
            current_section = {
                "name": TOTAL_SCORE_PATTERN.sub("", paragraph).strip(),
                "totalScore": float(total_match.group(1)) if total_match else None,
                "entries": [],
            }
            sections.append(current_section)
            per_question_score = None
        score_match = SCORE_PATTERN.search(paragraph)
        if score_match:
            per_question_score = float(score_match.group(1))

        markers = list(QUESTION_MARKER.finditer(paragraph))
        for index, marker in enumerate(markers):
            number = int(marker.group(1))
            end = markers[index + 1].start() if index + 1 < len(markers) else len(paragraph)
            answer = _clean_answer(paragraph[marker.end():end])
            if not answer or number in answers:
                continue
            if current_section is None:
                current_section = {"name": "答案", "totalScore": None, "entries": []}
                sections.append(current_section)
            entry = {"number": number, "answer": answer, "score": per_question_score}
            answers[number] = entry
            ordered_entries.append(entry)
            current_section["entries"].append(entry)

    for section in sections:
        entries = section["entries"]
        unscored = [entry for entry in entries if entry["score"] is None]
        if not unscored or section["totalScore"] is None:
            continue
        remaining = section["totalScore"] - sum(entry["score"] or 0 for entry in entries)
        if remaining > 0:
            score = round(remaining / len(unscored), 2)
            for entry in unscored:
                entry["score"] = score

    essay_answer = ""
    essay_score = None
    if essay_start is not None:
        heading = paragraphs[essay_start]
        heading_match = TOTAL_SCORE_PATTERN.search(heading)
        essay_score = float(heading_match.group(1)) if heading_match else None
        essay_lines = []
        inline = ESSAY_HEADING.search(heading)
        remainder = heading[inline.end():].strip() if inline else ""
        if remainder and "范文" not in remainder and not TOTAL_SCORE_PATTERN.fullmatch(remainder):
            essay_lines.append(remainder)
        for paragraph in paragraphs[essay_start + 1:transcript_start]:
            if "【详解】" in paragraph or "[总体分析]" in paragraph:
                break
            essay_lines.append(paragraph)
        essay_answer = "\n".join(essay_lines).strip()

    if not ordered_entries:
        raise ValueError("未识别到“题号．答案”内容，请检查答案文件格式")

    return {
        "suggestedName": _suggested_name(paragraphs),
        "answers": [
            {"number": entry["number"], "answer": entry["answer"], "score": entry["score"]}
            for entry in ordered_entries
        ],
        "essayAnswer": essay_answer,
        "essayScore": essay_score,
        "totalScore": round(sum(entry["score"] or 0 for entry in ordered_entries) + (essay_score or 0), 2),
        "warnings": [] if all(entry["score"] is not None for entry in ordered_entries) else ["部分题目未标明分值，已保留试卷中的原分值"],
    }
