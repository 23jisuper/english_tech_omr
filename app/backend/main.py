import json
import os
from pathlib import Path
from typing import Literal
from urllib.parse import quote

from fastapi import Body, FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from .answer_key import parse_answer_key
from .config import get, require
from .database import UPLOAD_DIR, connect, init_db, new_id, now_iso
from .omr.auto_detect import detect_sheet_layout
from .paths import RESOURCE_ROOT
from .grading import clamp_essay_score, grade_objective
from .omr_api import router as omr_router
from . import sheets as sheets_module
from . import grading_jobs

init_db()
sheets_module.ensure_store()
grading_jobs.reset_interrupted()
APP_VERSION = str(get("app", "version", default="1.0.0"))
app = FastAPI(title="英语智评 API", version=APP_VERSION)
app.include_router(omr_router)
CORS_ORIGINS = [origin.strip() for origin in os.getenv("CORS_ORIGINS", ",".join(get("app", "cors_origins", default=[]))).split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


ALLOWED_IMAGES: dict[str, str] = require("app", "upload", "allowed_images")
MAX_FILE_MB = require("app", "upload", "max_file_mb")
MAX_TOTAL_MB = require("app", "upload", "max_total_mb")
MAX_PAGES = require("app", "upload", "max_pages")
MAX_ANSWER_KEY_MB = require("app", "upload", "max_answer_key_mb")
MAX_FILE_SIZE = MAX_FILE_MB * 1024 * 1024
MAX_TOTAL_SIZE = MAX_TOTAL_MB * 1024 * 1024
MAX_ANSWER_KEY_SIZE = MAX_ANSWER_KEY_MB * 1024 * 1024
REVIEW_CONFIDENCE = require("app", "review_confidence")

TEMP_UPLOADS: dict[str, tuple[Path, str]] = {}


class QuestionIn(BaseModel):
    number: int = Field(ge=1)
    section: str = Field(min_length=1, max_length=40)
    type: Literal["single", "multiple", "fill", "essay"]
    score: float = Field(gt=0, le=1000)
    correctAnswer: str = ""
    alternatives: list[str] = []


class ExamIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    rubric: str = ""
    sheetId: str = ""
    questions: list[QuestionIn] = Field(min_length=1)

    @field_validator("questions")
    @classmethod
    def unique_numbers(cls, questions):
        numbers = [q.number for q in questions]
        if len(numbers) != len(set(numbers)):
            raise ValueError("题号不能重复")
        return questions


class ReviewIn(BaseModel):
    studentAnswer: str | None = None
    score: float | None = None
    reviewed: bool | None = None


def question_dict(row):
    return {
        "id": row["id"], "number": row["number"], "section": row["section"],
        "type": row["type"], "score": row["score"], "correctAnswer": row["correct_answer"],
        "alternatives": json.loads(row["alternatives"] or "[]"),
    }


def validate_exam_questions(questions: list[QuestionIn]) -> None:
    numbers = [question.number for question in questions]
    duplicates = sorted({number for number in numbers if numbers.count(number) > 1})
    if duplicates:
        preview = "、".join(str(number) for number in duplicates[:8])
        raise HTTPException(400, f"第 {preview} 题题号重复，请检查题目列表")

    missing = sorted(
        question.number for question in questions
        if question.type != "essay" and not question.correctAnswer.strip()
    )
    if missing:
        preview = "、".join(str(number) for number in missing[:8])
        more = "" if len(missing) <= 8 else f" 等 {len(missing)} 题"
        raise HTTPException(400, f"第 {preview} 题{more}还没有填写标准答案，无法保存")


def validate_exam_sheet(sheet_id: str, questions: list[QuestionIn]) -> str:
    sheet_id = (sheet_id or "").strip()
    if not sheet_id:
        return ""
    sheet = sheets_module.get_sheet(sheet_id)
    if sheet is None:
        raise HTTPException(400, "答题卡模板不存在，请在「答题卡管理」中确认")
    question_map = sheets_module.template_question_map(sheet_id)
    if not question_map:
        raise HTTPException(400, f"答题卡模板「{sheet['name']}」尚未完成标定，请先标定坐标再绑定试卷")
    unknown = sorted({
        q.number for q in questions
        if q.type in {"single", "multiple"} and q.number not in question_map
    })
    if unknown:
        preview = "、".join(str(number) for number in unknown[:8])
        more = "" if len(unknown) <= 8 else f" 等 {len(unknown)} 题"
        raise HTTPException(
            400,
            f"第 {preview} 题{more}在模板「{sheet['name']}」中没有对应的选项气泡，"
            "请核对题号，或改选与该答题卡匹配的模板",
        )
    return sheet_id


def exam_detail(db, exam_id):
    exam = db.execute("SELECT * FROM exams WHERE id=%s", (exam_id,)).fetchone()
    if not exam:
        raise HTTPException(404, "试卷不存在")
    questions = db.execute("SELECT * FROM questions WHERE exam_id=%s ORDER BY number", (exam_id,)).fetchall()
    return {
        "id": exam["id"], "name": exam["name"], "description": exam["description"],
        "rubric": exam["rubric"], "createdAt": exam["created_at"],
        "sheetId": exam.get("sheet_id") or "",
        "questions": [question_dict(q) for q in questions],
    }


def submission_image_paths(row):
    raw_path = row["image_path"]
    if raw_path.startswith("["):
        try:
            paths = json.loads(raw_path)
            if isinstance(paths, list):
                return [str(path) for path in paths]
        except json.JSONDecodeError:
            pass
    return [raw_path]


def submission_detail(db, submission_id):
    row = db.execute("""
        SELECT s.*, e.name exam_name,
        (SELECT COALESCE(SUM(score),0) FROM questions WHERE exam_id=s.exam_id) total_score
        FROM submissions s JOIN exams e ON e.id=s.exam_id WHERE s.id=%s
    """, (submission_id,)).fetchone()
    if not row:
        raise HTTPException(404, "批改记录不存在")
    answers = db.execute("""
        SELECT a.*, q.number,q.section,q.type,q.score max_score,q.correct_answer
        FROM answers a JOIN questions q ON q.id=a.question_id
        WHERE a.submission_id=%s ORDER BY q.number
    """, (submission_id,)).fetchall()
    page_count = len(submission_image_paths(row))
    return {
        "id": row["id"], "examId": row["exam_id"], "examName": row["exam_name"],
        "studentName": row["student_name"], "status": row["status"],
        "score": round(row["score"], 2), "totalScore": row["total_score"],
        "aiScore": round(row["ai_score"], 2), "reviewCount": sum(a["needs_review"] for a in answers),
        "createdAt": row["created_at"], "mode": row["mode"],
        "progress": row["progress"], "errorMessage": row["error_message"],
        "imageUrl": f"/api/submissions/{submission_id}/image",
        "imageUrls": [f"/api/submissions/{submission_id}/image?page={page}" for page in range(1, page_count + 1)],
        "answers": [{
            "id": a["id"], "questionId": a["question_id"], "number": a["number"],
            "section": a["section"], "type": a["type"], "maxScore": a["max_score"],
            "studentAnswer": a["student_answer"], "correctAnswer": a["correct_answer"],
            "score": a["score"], "confidence": a["confidence"], "feedback": a["feedback"],
            "needsReview": bool(a["needs_review"]), "reviewed": bool(a["reviewed"]),
            "detail": json.loads(a["detail"] or "{}"),
        } for a in answers],
    }


@app.get("/api/health")
def health():
    return {"status": "ok", "version": APP_VERSION, "mode": "live"}


@app.get("/api/exams")
def list_exams():
    with connect() as db:
        rows = db.execute("""
            SELECT e.*, COUNT(q.id) question_count, COALESCE(SUM(q.score),0) total_score,
            (SELECT COUNT(*) FROM submissions s WHERE s.exam_id=e.id) submission_count
            FROM exams e LEFT JOIN questions q ON q.exam_id=e.id
            GROUP BY e.id ORDER BY e.created_at DESC
        """).fetchall()
        return [{"id": r["id"], "name": r["name"], "description": r["description"],
                 "questionCount": r["question_count"], "totalScore": r["total_score"],
                 "submissionCount": r["submission_count"], "sheetId": r.get("sheet_id") or "",
                 "createdAt": r["created_at"]} for r in rows]


@app.get("/api/exams/{exam_id}")
def get_exam(exam_id: str):
    with connect() as db:
        return exam_detail(db, exam_id)


@app.post("/api/exams/import-answer-key")
async def import_answer_key(file: UploadFile = File(...)):
    content = await file.read(MAX_ANSWER_KEY_SIZE + 1)
    if len(content) > MAX_ANSWER_KEY_SIZE:
        raise HTTPException(413, f"答案文件不能超过 {MAX_ANSWER_KEY_MB} MB")
    try:
        return parse_answer_key(content, file.filename or "")
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/exams", status_code=201)
def create_exam(payload: ExamIn):
    validate_exam_questions(payload.questions)
    sheet_id = validate_exam_sheet(payload.sheetId, payload.questions)
    exam_id = new_id()
    with connect() as db:
        db.execute(
            "INSERT INTO exams (id, name, description, rubric, created_at, sheet_id) VALUES (%s,%s,%s,%s,%s,%s)",
            (exam_id, payload.name.strip(), payload.description, payload.rubric, now_iso(), sheet_id),
        )
        for q in payload.questions:
            db.execute("INSERT INTO questions VALUES (%s,%s,%s,%s,%s,%s,%s,%s)", (
                new_id(), exam_id, q.number, q.section.strip(), q.type, q.score,
                q.correctAnswer, json.dumps(q.alternatives, ensure_ascii=False),
            ))
        return exam_detail(db, exam_id)


@app.put("/api/exams/{exam_id}")
def update_exam(exam_id: str, payload: ExamIn):
    with connect() as db:
        if not db.execute("SELECT id FROM exams WHERE id=%s", (exam_id,)).fetchone():
            raise HTTPException(404, "试卷不存在")
        validate_exam_questions(payload.questions)
        db.execute("UPDATE exams SET name=%s, description=%s, rubric=%s, sheet_id=%s WHERE id=%s", (
            payload.name.strip(), payload.description, payload.rubric,
            validate_exam_sheet(payload.sheetId, payload.questions), exam_id,
        ))
        existing = {row["number"]: row for row in db.execute("SELECT * FROM questions WHERE exam_id=%s", (exam_id,)).fetchall()}
        incoming_numbers = set()
        for q in payload.questions:
            incoming_numbers.add(q.number)
            alternatives = json.dumps(q.alternatives, ensure_ascii=False)
            if q.number in existing:
                db.execute("UPDATE questions SET section=%s, type=%s, score=%s, correct_answer=%s, alternatives=%s WHERE id=%s", (
                    q.section.strip(), q.type, q.score, q.correctAnswer, alternatives, existing[q.number]["id"],
                ))
            else:
                db.execute("INSERT INTO questions VALUES (%s,%s,%s,%s,%s,%s,%s,%s)", (
                    new_id(), exam_id, q.number, q.section.strip(), q.type, q.score,
                    q.correctAnswer, alternatives,
                ))
        for number, row in existing.items():
            if number not in incoming_numbers:
                db.execute("DELETE FROM questions WHERE id=%s", (row["id"],))
        return exam_detail(db, exam_id)


@app.delete("/api/exams/{exam_id}", status_code=204)
def delete_exam(exam_id: str):
    with connect() as db:
        rows = db.execute("SELECT image_path FROM submissions WHERE exam_id=%s", (exam_id,)).fetchall()
        if not db.execute("SELECT id FROM exams WHERE id=%s", (exam_id,)).fetchone():
            raise HTTPException(404, "试卷不存在")
        db.execute("DELETE FROM exams WHERE id=%s", (exam_id,))
    for row in rows:
        for image_path in submission_image_paths(row):
            Path(image_path).unlink(missing_ok=True)


@app.get("/api/sheets")
def list_sheets():
    return sheets_module.list_sheets()


@app.post("/api/sheets/import", status_code=201)
async def import_sheet(name: str = Form(""), file: UploadFile = File(...)):
    content = await file.read(sheets_module.MAX_SHEET_FILE_SIZE + 1)
    if len(content) > sheets_module.MAX_SHEET_FILE_SIZE:
        raise HTTPException(413, f"答题卡文件不能超过 {sheets_module.MAX_SHEET_FILE_MB} MB")
    try:
        return sheets_module.import_sheet(name, file.filename or "", content)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.post("/api/sheets/import-json", status_code=201)
async def import_sheet_json(name: str = Form(""), file: UploadFile = File(...)):
    content = await file.read(sheets_module.MAX_JSON_FILE_SIZE + 1)
    if not content:
        raise HTTPException(400, "上传的是空文件")
    if len(content) > sheets_module.MAX_JSON_FILE_SIZE:
        raise HTTPException(413, f"模板 JSON 不能超过 {sheets_module.MAX_JSON_FILE_MB} MB")
    try:
        return sheets_module.import_sheet_json(name, file.filename or "", content)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/sheets/{sheet_id}/export")
def export_sheet(sheet_id: str):
    try:
        name, payload = sheets_module.export_sheet(sheet_id)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return JSONResponse(
        payload,
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name, safe='')}.json"},
    )


@app.post("/api/sheets/{sheet_id}/activate")
def activate_sheet(sheet_id: str):
    try:
        return sheets_module.activate_sheet(sheet_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.get("/api/sheets/{sheet_id}/preview")
def sheet_preview(sheet_id: str, page: int = 1):
    content = sheets_module.read_preview(sheet_id, page)
    if content is None:
        raise HTTPException(404, "预览不存在（该模板没有页面图）")
    return Response(content=content, media_type="image/png")


@app.delete("/api/sheets/{sheet_id}", status_code=204)
def delete_sheet(sheet_id: str):
    try:
        sheets_module.delete_sheet(sheet_id)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.get("/api/sheets/{sheet_id}/calibration")
def get_sheet_calibration(sheet_id: str):
    return sheets_module.read_calibration(sheet_id)


@app.get("/api/sheets/{sheet_id}/layout")
def get_sheet_layout(sheet_id: str):
    try:
        return sheets_module.layout_preview(sheet_id)
    except ValueError as exc:
        raise HTTPException(404, str(exc)) from exc


@app.get("/api/sheets/{sheet_id}/questions")
def sheet_questions(sheet_id: str):
    sheet = sheets_module.get_sheet(sheet_id)
    if sheet is None:
        raise HTTPException(404, "答题卡模板不存在")
    mapping = sheets_module.template_question_map(sheet_id)
    return {
        "id": sheet["id"],
        "name": sheet["name"],
        "calibrated": bool(mapping),
        "questions": [
            {"number": number, "options": options}
            for number, options in sorted(mapping.items())
        ],
    }


@app.get("/api/sheets/{sheet_id}/auto-detect")
def auto_detect_sheet_layout(sheet_id: str, page: int = 1, order: str = "column", anchors_only: bool = False):
    if order not in {"column", "row"}:
        raise HTTPException(400, "order 仅支持 column 或 row")
    content = sheets_module.read_preview(sheet_id, page)
    if content is None:
        raise HTTPException(404, "预览不存在（该模板没有页面图）")
    try:
        return detect_sheet_layout(content, order=order, anchors_only=anchors_only)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.put("/api/sheets/{sheet_id}/calibration")
def save_sheet_calibration(sheet_id: str, spec: dict = Body(...)):
    try:
        saved = sheets_module.save_calibration(sheet_id, spec)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return saved


@app.get("/api/submissions")
def list_submissions(exam_id: str | None = None):
    query = """SELECT s.*,e.name exam_name,
        (SELECT COALESCE(SUM(score),0) FROM questions WHERE exam_id=s.exam_id) total_score,
        (SELECT COUNT(*) FROM answers a WHERE a.submission_id=s.id AND a.needs_review=1) review_count
        FROM submissions s JOIN exams e ON e.id=s.exam_id"""
    params = ()
    if exam_id:
        query += " WHERE s.exam_id=%s"
        params = (exam_id,)
    query += " ORDER BY s.created_at DESC"
    with connect() as db:
        rows = db.execute(query, params).fetchall()
        return [{"id": r["id"], "examId": r["exam_id"], "examName": r["exam_name"],
                 "studentName": r["student_name"], "status": r["status"], "score": r["score"],
                 "totalScore": r["total_score"], "aiScore": r["ai_score"],
                 "reviewCount": r["review_count"], "createdAt": r["created_at"], "mode": r["mode"],
                 "progress": r["progress"], "errorMessage": r["error_message"]} for r in rows]


@app.get("/api/submissions/{submission_id}")
def get_submission(submission_id: str):
    with connect() as db:
        return submission_detail(db, submission_id)


def _submission_status_payload(db, submission_id: str):
    row = db.execute(
        """
        SELECT s.id, s.status, s.progress, s.error_message, s.score, s.finished_at,
               (SELECT COALESCE(SUM(score),0) FROM questions WHERE exam_id=s.exam_id) total_score,
               (SELECT COUNT(*) FROM answers a WHERE a.submission_id=s.id AND a.needs_review=1) review_count
        FROM submissions s WHERE s.id=%s
        """,
        (submission_id,),
    ).fetchone()
    if not row:
        raise HTTPException(404, "批改记录不存在")
    return {
        "id": row["id"], "status": row["status"], "progress": row["progress"],
        "errorMessage": row["error_message"], "score": round(row["score"], 2),
        "totalScore": row["total_score"], "reviewCount": row["review_count"],
        "finishedAt": row["finished_at"],
    }


@app.get("/api/submissions/{submission_id}/status")
def submission_status(submission_id: str):
    with connect() as db:
        return _submission_status_payload(db, submission_id)


@app.post("/api/submissions/{submission_id}/retry")
def retry_submission(submission_id: str):
    with connect() as db:
        row = db.execute("SELECT id, status FROM submissions WHERE id=%s", (submission_id,)).fetchone()
        if not row:
            raise HTTPException(404, "批改记录不存在")
        if row["status"] != "failed":
            raise HTTPException(409, "只有批改失败的任务可以重试")
        db.execute(
            "UPDATE submissions SET status='pending', progress=0, error_message='',"
            " started_at='', finished_at='' WHERE id=%s",
            (submission_id,),
        )
    grading_jobs.enqueue(submission_id)
    with connect() as db:
        return _submission_status_payload(db, submission_id)


@app.post("/api/uploads/answer-pages", status_code=201)
async def upload_answer_page(file: UploadFile = File(...)):
    if file.content_type not in ALLOWED_IMAGES:
        raise HTTPException(415, f"{file.filename} 格式不支持，仅支持 JPG、PNG、WebP")
    content = await file.read(MAX_FILE_SIZE + 1)
    if not content:
        raise HTTPException(400, f"{file.filename} 是空文件")
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, f"{file.filename} 超过 {MAX_FILE_MB} MB")
    upload_id = new_id()
    path = UPLOAD_DIR / f"tmp_{upload_id}{ALLOWED_IMAGES[file.content_type]}"
    path.write_bytes(content)
    TEMP_UPLOADS[upload_id] = (path, file.content_type)
    return {"id": upload_id}


class AssembleIn(BaseModel):
    student_name: str = Field(min_length=1, max_length=80)
    sheet_id: str = ""
    upload_ids: list[str] = Field(min_length=1)


@app.post("/api/exams/{exam_id}/submissions/assemble", status_code=201)
def assemble_submission(exam_id: str, payload: AssembleIn):
    if not 1 <= len(payload.upload_ids) <= MAX_PAGES:
        raise HTTPException(400, f"请上传 1 到 {MAX_PAGES} 张答题卡页面图片")
    pages = []
    used = []
    total_size = 0
    for upload_id in payload.upload_ids:
        item = TEMP_UPLOADS.get(upload_id)
        if item is None or not item[0].exists():
            raise HTTPException(400, "答题卡图片已失效，请重新上传")
        path, mime_type = item
        content = path.read_bytes()
        total_size += len(content)
        if total_size > MAX_TOTAL_SIZE:
            raise HTTPException(413, f"一次上传的答题卡总大小不能超过 {MAX_TOTAL_MB} MB")
        pages.append((content, mime_type))
        used.append(upload_id)
    try:
        return _create_submission(exam_id, payload.student_name, payload.sheet_id, pages)
    finally:
        for upload_id in used:
            item = TEMP_UPLOADS.pop(upload_id, None)
            if item is not None:
                item[0].unlink(missing_ok=True)


@app.post("/api/exams/{exam_id}/submissions", status_code=201)
async def create_submission(
    exam_id: str,
    student_name: str = Form(min_length=1, max_length=80),
    sheet_id: str = Form(""),
    files: list[UploadFile] = File(...),
):
    if not 1 <= len(files) <= MAX_PAGES:
        raise HTTPException(400, f"请上传 1 到 {MAX_PAGES} 张答题卡页面图片")
    pages = []
    total_size = 0
    for file in files:
        if file.content_type not in ALLOWED_IMAGES:
            raise HTTPException(415, f"{file.filename} 格式不支持，仅支持 JPG、PNG、WebP")
        content = await file.read(MAX_FILE_SIZE + 1)
        if not content:
            raise HTTPException(400, f"{file.filename} 是空文件")
        if len(content) > MAX_FILE_SIZE:
            raise HTTPException(413, f"{file.filename} 超过 {MAX_FILE_MB} MB")
        total_size += len(content)
        if total_size > MAX_TOTAL_SIZE:
            raise HTTPException(413, f"一次上传的答题卡总大小不能超过 {MAX_TOTAL_MB} MB")
        pages.append((content, file.content_type))
    return _create_submission(exam_id, student_name, sheet_id, pages)


def _create_submission(exam_id, student_name, sheet_id, pages):
    with connect() as db:
        exam = exam_detail(db, exam_id)
        question_rows = db.execute("SELECT id FROM questions WHERE exam_id=%s", (exam_id,)).fetchall()
    if not question_rows:
        raise HTTPException(400, "试卷还没有题目，无法批改")
    # 模板优先级：显式指定 → 试卷绑定 → 全局默认
    resolved_sheet_id = sheet_id or exam.get("sheetId") or ""
    sheet = sheets_module.get_sheet(resolved_sheet_id) if resolved_sheet_id else sheets_module.active_sheet()
    if resolved_sheet_id and sheet is None:
        raise HTTPException(400, "答题卡模板不存在，请在「答题卡管理」中确认")
    if sheet is None:
        raise HTTPException(400, "尚未设置答题卡模板，请先在「答题卡管理」中选择当前答题卡")
    if sheets_module.resolve_template_spec(sheet["id"]) is None:
        raise HTTPException(
            400,
            f"答题卡模板「{sheet['name']}」尚未标定坐标，选择题无法识别。"
            "请先在「答题卡管理」中完成该模板的坐标标定",
        )
    if grading_jobs.queue_depth() >= grading_jobs.QUEUE_LIMIT:
        raise HTTPException(429, "当前排队批改的任务较多，请稍后再提交")

    image_paths = []
    try:
        for content, mime_type in pages:
            image_path = UPLOAD_DIR / f"{new_id()}{ALLOWED_IMAGES[mime_type]}"
            image_path.write_bytes(content)
            image_paths.append(image_path)
        submission_id = new_id()
        with connect() as db:
            db.execute(
                "INSERT INTO submissions"
                " (id, exam_id, student_name, image_path, status, score, ai_score, mode, created_at, sheet_id, progress)"
                " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (submission_id, exam_id, student_name.strip(),
                 json.dumps([str(path) for path in image_paths]), "pending", 0, 0, "live",
                 now_iso(), sheet["id"], 0),
            )
            detail = submission_detail(db, submission_id)
    except Exception:
        for image_path in image_paths:
            image_path.unlink(missing_ok=True)
        raise
    grading_jobs.enqueue(submission_id)
    return detail


@app.patch("/api/submissions/{submission_id}/answers/{answer_id}")
@app.put("/api/submissions/{submission_id}/answers/{answer_id}")
def review_answer(submission_id: str, answer_id: str, payload: ReviewIn):
    with connect() as db:
        answer = db.execute("SELECT a.*,q.type,q.score max_score,q.correct_answer,q.alternatives FROM answers a JOIN questions q ON q.id=a.question_id WHERE a.id=%s AND a.submission_id=%s", (answer_id, submission_id)).fetchone()
        if not answer:
            raise HTTPException(404, "答案记录不存在")
        student_answer = answer["student_answer"] if payload.studentAnswer is None else payload.studentAnswer.strip()
        score = answer["score"]
        feedback = answer["feedback"]
        if payload.studentAnswer is not None and answer["type"] != "essay":
            score, feedback = grade_objective(answer, student_answer)
        elif payload.score is not None:
            score = clamp_essay_score(payload.score, answer["max_score"])
        reviewed = answer["reviewed"] if payload.reviewed is None else int(payload.reviewed)
        needs_review = 0 if reviewed else answer["needs_review"]
        db.execute("UPDATE answers SET student_answer=%s,score=%s,feedback=%s,reviewed=%s,needs_review=%s WHERE id=%s", (
            student_answer, score, feedback, reviewed, needs_review, answer_id,
        ))
        total = db.execute("SELECT COALESCE(SUM(score),0) AS total FROM answers WHERE submission_id=%s", (submission_id,)).fetchone()["total"]
        db.execute("UPDATE submissions SET score=%s WHERE id=%s", (total, submission_id))
        return submission_detail(db, submission_id)


@app.post("/api/submissions/{submission_id}/finalize")
def finalize_submission(submission_id: str):
    with connect() as db:
        row = db.execute("SELECT * FROM submissions WHERE id=%s", (submission_id,)).fetchone()
        if not row:
            raise HTTPException(404, "批改记录不存在")
        pending = db.execute("SELECT COUNT(*) AS pending FROM answers WHERE submission_id=%s AND needs_review=1", (submission_id,)).fetchone()["pending"]
        if pending:
            raise HTTPException(409, f"仍有 {pending} 道题待复核，完成后才能发布成绩")
        db.execute("UPDATE submissions SET status='completed' WHERE id=%s", (submission_id,))
        return submission_detail(db, submission_id)


@app.delete("/api/submissions/{submission_id}", status_code=204)
def delete_submission(submission_id: str):
    with connect() as db:
        row = db.execute("SELECT image_path FROM submissions WHERE id=%s", (submission_id,)).fetchone()
        if not row:
            raise HTTPException(404, "批改记录不存在")
        for path in submission_image_paths(row):
            try:
                (UPLOAD_DIR / path).unlink()
            except OSError:
                pass
        db.execute("DELETE FROM submissions WHERE id=%s", (submission_id,))


@app.get("/api/submissions/{submission_id}/image")
def submission_image(submission_id: str, page: int = 1):
    with connect() as db:
        row = db.execute("SELECT image_path FROM submissions WHERE id=%s", (submission_id,)).fetchone()
    if not row:
        raise HTTPException(404, "批改记录不存在")
    paths = submission_image_paths(row)
    if not 1 <= page <= len(paths):
        raise HTTPException(404, "答题卡页面不存在")
    if not Path(paths[page - 1]).is_file():
        raise HTTPException(404, "答题卡图片不存在")
    return FileResponse(paths[page - 1])


DIST_DIR = RESOURCE_ROOT / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=DIST_DIR, html=True), name="frontend")
