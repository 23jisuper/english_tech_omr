import hashlib
import json
import os
import secrets
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from fastapi import Body, FastAPI, File, Form, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from .ai_service import (
    DEFAULT_PROMPTS, MASKED_KEY_PREFIX, active_model, configured_models, connection_summary,
    get_prompts, provider_config, recognize, saved_connection, test_connection,
)
from .answer_key import parse_answer_key
from .config import get, require
from .database import DB_PATH, UPLOAD_DIR, connect, get_setting, init_db, new_id, now_iso, save_settings
from .omr.auto_detect import detect_sheet_layout
from .omr.registry import BUILTIN_TEMPLATE_KEYS
from .paths import RESOURCE_ROOT
from .grading import clamp_essay_score, grade_objective
from .omr_api import router as omr_router
from . import sheets as sheets_module

init_db()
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


# ---------- 登录鉴权 ----------
# 账号密码在 config.yaml 的 app.auth 段配置；该段缺省时为单机免登录模式。
# 环境变量 APP_AUTH=0 可临时关闭鉴权（本机调试/自动化测试）。

def config_auth() -> dict | None:
    """config.yaml app.auth：有 username 即启用登录；password 为空串表示待首次初始化。"""
    if os.getenv("APP_AUTH") == "0":
        return None
    auth = get("app", "auth", default=None) or {}
    if isinstance(auth, dict) and auth.get("username"):
        return {"username": str(auth["username"]), "password": str(auth.get("password") or "")}
    return None


def auth_credentials() -> tuple[str, str] | None:
    """(username, password)；password 为空串表示密码尚未初始化（登录仍然强制）。"""
    auth = config_auth()
    return (auth["username"], auth["password"]) if auth else None


def password_hash_matches(salt_and_hash: str, password: str) -> bool:
    salt, _, expected = salt_and_hash.partition("$")
    if not (salt and expected):
        return False
    return secrets.compare_digest(hashlib.sha256((salt + password).encode()).hexdigest(), expected)


def omr_lab_enabled() -> bool:
    """OMR 试验台功能开关（config.yaml app.features.omr_lab，缺省开启）。

    环境变量 APP_FEATURES=1 可强制开启全部功能开关（本机调试/自动化测试）。
    """
    if os.getenv("APP_FEATURES") == "1":
        return True
    return bool(get("app", "features", "omr_lab", default=True))


def sheets_manage_enabled() -> bool:
    """答题卡管理功能开关（config.yaml app.features.sheets_manage，缺省开启）。"""
    if os.getenv("APP_FEATURES") == "1":
        return True
    return bool(get("app", "features", "sheets_manage", default=True))


def ui_theme() -> str:
    """界面风格（config.yaml app.ui.theme）：warm 暖色插画风（默认）| minimal 简约风。"""
    theme = str(get("app", "ui", "theme", default="warm") or "warm").strip().lower()
    return theme if theme in {"warm", "minimal"} else "warm"


@app.middleware("http")
async def auth_middleware(request, call_next):
    path = request.url.path
    if path.startswith("/api/omr") and not omr_lab_enabled():
        return JSONResponse({"detail": "OMR 试验台已被管理员关闭（app.features.omr_lab）"}, status_code=403)
    # 答题卡管理关闭时仅放行模板列表 GET /api/sheets（批改页选择模板仍需要），管理类接口一律拒绝
    if path.startswith("/api/sheets") and not sheets_manage_enabled() and not (path == "/api/sheets" and request.method == "GET"):
        return JSONResponse({"detail": "答题卡管理已被管理员关闭（app.features.sheets_manage）"}, status_code=403)
    if path.startswith("/api") and path not in ("/api/health", "/api/auth/login", "/api/auth/status", "/api/auth/init") and auth_credentials():
        token = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
        if not token or token != get_setting("auth_token"):
            return JSONResponse({"detail": "未登录或登录已失效"}, status_code=401)
    return await call_next(request)

# 上传限制来自项目根目录 config.yaml 的 app.upload 段。
ALLOWED_IMAGES: dict[str, str] = require("app", "upload", "allowed_images")
MAX_FILE_MB = require("app", "upload", "max_file_mb")
MAX_TOTAL_MB = require("app", "upload", "max_total_mb")
MAX_PAGES = require("app", "upload", "max_pages")
MAX_ANSWER_KEY_MB = require("app", "upload", "max_answer_key_mb")
MAX_FILE_SIZE = MAX_FILE_MB * 1024 * 1024
MAX_TOTAL_SIZE = MAX_TOTAL_MB * 1024 * 1024
MAX_ANSWER_KEY_SIZE = MAX_ANSWER_KEY_MB * 1024 * 1024
REVIEW_CONFIDENCE = require("app", "review_confidence")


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


class ModelTestIn(BaseModel):
    baseUrl: str | None = None
    apiKey: str | None = None
    model: str | None = None
    timeout: float | None = Field(default=None, ge=1, le=300)


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=60)
    password: str = Field(min_length=1, max_length=120)


class AuthInitIn(BaseModel):
    password: str = Field(min_length=6, max_length=64)


class ConnectionIn(BaseModel):
    baseUrl: str = Field(default="", max_length=500)
    apiKey: str = Field(default="", max_length=500)
    model: str = Field(default="", max_length=200)
    timeout: float = Field(default=120, ge=1, le=300)


class PromptSettings(BaseModel):
    common: str = Field(min_length=1, max_length=12000)
    fill: str = Field(min_length=1, max_length=12000)
    essay: str = Field(min_length=1, max_length=12000)


class SettingsIn(BaseModel):
    activeModel: str = Field(default="", max_length=200)
    prompts: PromptSettings
    connection: ConnectionIn | None = None


def settings_detail():
    return {
        "configuredModels": configured_models(), "activeModel": active_model(),
        "prompts": get_prompts(), "defaultPrompts": DEFAULT_PROMPTS,
        "connection": connection_summary(),
    }


def question_dict(row):
    return {
        "id": row["id"], "number": row["number"], "section": row["section"],
        "type": row["type"], "score": row["score"], "correctAnswer": row["correct_answer"],
        "alternatives": json.loads(row["alternatives"] or "[]"),
    }


def exam_detail(db, exam_id):
    exam = db.execute("SELECT * FROM exams WHERE id=?", (exam_id,)).fetchone()
    if not exam:
        raise HTTPException(404, "试卷不存在")
    questions = db.execute("SELECT * FROM questions WHERE exam_id=? ORDER BY number", (exam_id,)).fetchall()
    return {
        "id": exam["id"], "name": exam["name"], "description": exam["description"],
        "rubric": exam["rubric"], "createdAt": exam["created_at"],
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
        FROM submissions s JOIN exams e ON e.id=s.exam_id WHERE s.id=?
    """, (submission_id,)).fetchone()
    if not row:
        raise HTTPException(404, "批改记录不存在")
    answers = db.execute("""
        SELECT a.*, q.number,q.section,q.type,q.score max_score,q.correct_answer
        FROM answers a JOIN questions q ON q.id=a.question_id
        WHERE a.submission_id=? ORDER BY q.number
    """, (submission_id,)).fetchall()
    page_count = len(submission_image_paths(row))
    return {
        "id": row["id"], "examId": row["exam_id"], "examName": row["exam_name"],
        "studentName": row["student_name"], "status": row["status"],
        "score": round(row["score"], 2), "totalScore": row["total_score"],
        "aiScore": round(row["ai_score"], 2), "reviewCount": sum(a["needs_review"] for a in answers),
        "createdAt": row["created_at"], "mode": row["mode"],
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
    provider, configured = provider_config()
    return {"status": "ok", "version": APP_VERSION, "aiProvider": provider, "aiConfigured": configured, "mode": "live", "theme": ui_theme(), "features": {"omrLab": omr_lab_enabled(), "sheetsManage": sheets_manage_enabled()}}


@app.post("/api/auth/login")
def login(payload: LoginIn):
    auth = config_auth()
    username = payload.username.strip()
    token = secrets.token_hex(32)
    if not auth:
        username = username or "老师"
    elif auth["password"]:
        # config.yaml 配置了明文密码（本地开发模式）
        if (username, payload.password) != (auth["username"], auth["password"]):
            raise HTTPException(401, "账号或密码不正确")
    else:
        # 发布模式：config.yaml 只带账号，密码是首次启动时初始化的加盐哈希
        saved = get_setting("auth_password", "")
        if not saved:
            raise HTTPException(409, "登录密码尚未初始化，请先完成首次设置")
        if username != auth["username"] or not password_hash_matches(saved, payload.password):
            raise HTTPException(401, "账号或密码不正确")
    save_settings({"auth_token": token})
    return {"token": token, "username": username}


@app.get("/api/auth/status")
def auth_status():
    auth = config_auth()
    if not auth:
        return {"required": False, "initialized": True}
    return {
        "required": True,
        "initialized": bool(auth["password"] or get_setting("auth_password", "")),
        "username": auth["username"],
    }


@app.post("/api/auth/init")
def init_auth(payload: AuthInitIn):
    """首次启动设置密码：仅在 config.yaml 密码为空且从未初始化时可用（发布包专用）。"""
    auth = config_auth()
    if not auth:
        raise HTTPException(400, "当前未启用登录（config.yaml 未配置 app.auth）")
    if auth["password"] or get_setting("auth_password", ""):
        raise HTTPException(403, "登录密码已初始化；如需重置请修改 config.yaml 或删除 data/grading.db")
    salt = secrets.token_hex(8)
    token = secrets.token_hex(32)
    save_settings({
        "auth_password": f"{salt}${hashlib.sha256((salt + payload.password).encode()).hexdigest()}",
        "auth_token": token,
    })
    return {"token": token, "username": auth["username"]}


@app.post("/api/auth/logout")
def logout():
    save_settings({"auth_token": ""})
    return {"ok": True}


@app.post("/api/ai/test")
def test_model(payload: ModelTestIn):
    try:
        return test_connection(payload.baseUrl, payload.apiKey, payload.model, payload.timeout)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(502, str(exc)) from exc


@app.get("/api/settings")
def get_settings():
    return settings_detail()


@app.put("/api/settings")
def update_settings(payload: SettingsIn):
    values = {"active_model": payload.activeModel.strip(), "recognition_prompts": json.dumps(payload.prompts.model_dump(), ensure_ascii=False)}
    if payload.connection is not None:
        # 前端直接配置模型：保存完整连接，激活模型随之切换；打码值或空密钥表示沿用原密钥。
        conn = payload.connection
        base_url = conn.baseUrl.strip().rstrip("/")
        model = conn.model.strip()
        api_key = conn.apiKey.strip()
        if not api_key or api_key.startswith(MASKED_KEY_PREFIX):
            api_key = str(saved_connection().get("api_key") or "")
        if not (base_url and model and api_key):
            raise HTTPException(400, "请完整填写 Base URL、模型名称与 API Key（已保存过密钥时留空即可沿用）")
        if urlparse(base_url).scheme not in {"http", "https"}:
            raise HTTPException(400, "Base URL 必须是有效的 HTTP 或 HTTPS 地址")
        values["model_connection"] = json.dumps(
            {"base_url": base_url, "api_key": api_key, "model": model, "timeout": conn.timeout}, ensure_ascii=False)
        values["active_model"] = model
    elif values["active_model"]:
        if values["active_model"] not in configured_models():
            raise HTTPException(400, "请选择服务端已配置的模型")
    else:
        values["active_model"] = active_model()
    save_settings(values)
    return settings_detail()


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
                 "submissionCount": r["submission_count"],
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
    exam_id = new_id()
    with connect() as db:
        db.execute("INSERT INTO exams VALUES (?,?,?,?,?)", (exam_id, payload.name.strip(), payload.description, payload.rubric, now_iso()))
        for q in payload.questions:
            db.execute("INSERT INTO questions VALUES (?,?,?,?,?,?,?,?)", (
                new_id(), exam_id, q.number, q.section.strip(), q.type, q.score,
                q.correctAnswer, json.dumps(q.alternatives, ensure_ascii=False),
            ))
        return exam_detail(db, exam_id)


@app.put("/api/exams/{exam_id}")
def update_exam(exam_id: str, payload: ExamIn):
    """整体更新试卷。题目按题号做原地更新：已有题号的批改记录得以保留，
    仅被移除题号的答案随级联删除，新增题号分配新 id。"""
    with connect() as db:
        if not db.execute("SELECT id FROM exams WHERE id=?", (exam_id,)).fetchone():
            raise HTTPException(404, "试卷不存在")
        db.execute("UPDATE exams SET name=?, description=?, rubric=? WHERE id=?", (
            payload.name.strip(), payload.description, payload.rubric, exam_id,
        ))
        existing = {row["number"]: row for row in db.execute("SELECT * FROM questions WHERE exam_id=?", (exam_id,)).fetchall()}
        incoming_numbers = set()
        for q in payload.questions:
            incoming_numbers.add(q.number)
            alternatives = json.dumps(q.alternatives, ensure_ascii=False)
            if q.number in existing:
                db.execute("UPDATE questions SET section=?, type=?, score=?, correct_answer=?, alternatives=? WHERE id=?", (
                    q.section.strip(), q.type, q.score, q.correctAnswer, alternatives, existing[q.number]["id"],
                ))
            else:
                db.execute("INSERT INTO questions VALUES (?,?,?,?,?,?,?,?)", (
                    new_id(), exam_id, q.number, q.section.strip(), q.type, q.score,
                    q.correctAnswer, alternatives,
                ))
        for number, row in existing.items():
            if number not in incoming_numbers:
                db.execute("DELETE FROM questions WHERE id=?", (row["id"],))
        return exam_detail(db, exam_id)


@app.delete("/api/exams/{exam_id}", status_code=204)
def delete_exam(exam_id: str):
    """删除试卷及其题目、全部批改记录与已上传的答题卡图片（数据库级联删除）。"""
    with connect() as db:
        rows = db.execute("SELECT image_path FROM submissions WHERE exam_id=?", (exam_id,)).fetchall()
        if not db.execute("SELECT id FROM exams WHERE id=?", (exam_id,)).fetchone():
            raise HTTPException(404, "试卷不存在")
        db.execute("DELETE FROM exams WHERE id=?", (exam_id,))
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
        raise HTTPException(404, "预览不存在（内置模板无预览图）")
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


@app.get("/api/sheets/{sheet_id}/auto-detect")
def auto_detect_sheet_layout(sheet_id: str, page: int = 1):
    """自动检测模板版式：定位标 + 气泡题组（教师核对题号映射后保存生效）。"""
    content = sheets_module.read_preview(sheet_id, page)
    if content is None:
        raise HTTPException(404, "预览不存在（内置模板无预览图）")
    try:
        return detect_sheet_layout(content)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.put("/api/sheets/{sheet_id}/calibration")
def save_sheet_calibration(sheet_id: str, spec: dict = Body(...)):
    try:
        return sheets_module.save_calibration(sheet_id, spec)
    except PermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc


@app.get("/api/submissions")
def list_submissions(exam_id: str | None = None):
    query = """SELECT s.*,e.name exam_name,
        (SELECT COALESCE(SUM(score),0) FROM questions WHERE exam_id=s.exam_id) total_score,
        (SELECT COUNT(*) FROM answers a WHERE a.submission_id=s.id AND a.needs_review=1) review_count
        FROM submissions s JOIN exams e ON e.id=s.exam_id"""
    params = ()
    if exam_id:
        query += " WHERE s.exam_id=?"
        params = (exam_id,)
    query += " ORDER BY s.created_at DESC"
    with connect() as db:
        rows = db.execute(query, params).fetchall()
        return [{"id": r["id"], "examId": r["exam_id"], "examName": r["exam_name"],
                 "studentName": r["student_name"], "status": r["status"], "score": r["score"],
                 "totalScore": r["total_score"], "aiScore": r["ai_score"],
                 "reviewCount": r["review_count"], "createdAt": r["created_at"], "mode": r["mode"]} for r in rows]


@app.get("/api/submissions/{submission_id}")
def get_submission(submission_id: str):
    with connect() as db:
        return submission_detail(db, submission_id)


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
    with connect() as db:
        exam = exam_detail(db, exam_id)
        questions = db.execute("SELECT * FROM questions WHERE exam_id=? ORDER BY number", (exam_id,)).fetchall()
    # 选择题强制本地 OMR：内置模板（注册表）用硬编码坐标，自定义模板必须先完成可视化标定。
    # 未标定的模板直接拒绝（不存在"全部交给 AI"的兜底路径）。
    sheet = sheets_module.get_sheet(sheet_id) if sheet_id else sheets_module.active_sheet()
    if sheet_id and sheet is None:
        raise HTTPException(400, "答题卡模板不存在，请在「答题卡管理」中确认")
    if sheet is None:
        raise HTTPException(400, "尚未设置答题卡模板，请先在「答题卡管理」中选择当前答题卡")
    if sheet["templateKey"] in BUILTIN_TEMPLATE_KEYS:
        custom_spec = None
        template_key = sheet["templateKey"]
    else:
        custom_spec = sheets_module.read_calibration(sheet["id"])
        template_key = None
        if custom_spec is None:
            raise HTTPException(
                400,
                f"答题卡模板「{sheet['name']}」尚未标定坐标，选择题无法识别。"
                "请先在「答题卡管理」中完成该模板的坐标标定",
            )
    try:
        results, mode = recognize(pages, questions, exam["rubric"], custom_spec=custom_spec, template_key=template_key)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(502, str(exc)) from exc
    result_map = {}
    for result in results:
        try:
            result_map[int(result.get("number"))] = result
        except (TypeError, ValueError, AttributeError):
            continue
    image_paths = []
    for content, mime_type in pages:
        image_path = UPLOAD_DIR / f"{new_id()}{ALLOWED_IMAGES[mime_type]}"
        image_path.write_bytes(content)
        image_paths.append(image_path)
    submission_id = new_id()
    total = 0.0
    try:
        with connect() as db:
            db.execute("INSERT INTO submissions VALUES (?,?,?,?,?,?,?,?,?)", (
                submission_id, exam_id, student_name.strip(), json.dumps([str(path) for path in image_paths]), "reviewing", 0, 0, mode, now_iso(),
            ))
            for question in questions:
                result = result_map.get(question["number"], {})
                answer = str(result.get("answer") or "").strip()
                try:
                    confidence = max(0.0, min(1.0, float(result.get("confidence", 0))))
                except (TypeError, ValueError):
                    confidence = 0.0
                if question["type"] == "essay":
                    score = clamp_essay_score(result.get("score"), question["score"])
                else:
                    score, rule_feedback = grade_objective(question, answer)
                feedback = str(result.get("feedback") or rule_feedback if question["type"] != "essay" else result.get("feedback") or "请教师复核作文评分。")
                if not result:
                    if question["type"] in {"single", "multiple"}:
                        feedback = "本地 OMR 未能识别该题，请对照原图人工录入。"
                    else:
                        feedback = "AI 未返回该题结果，请人工录入。"
                needs_review = confidence < REVIEW_CONFIDENCE or not answer or question["type"] == "essay"
                detail = json.dumps(result.get("detail") or {}, ensure_ascii=False)
                db.execute("INSERT INTO answers VALUES (?,?,?,?,?,?,?,?,?,?)", (
                    new_id(), submission_id, question["id"], answer, score, confidence,
                    feedback, int(needs_review), 0, detail,
                ))
                total += score
            db.execute("UPDATE submissions SET score=?,ai_score=? WHERE id=?", (total, total, submission_id))
            return submission_detail(db, submission_id)
    except Exception:
        for image_path in image_paths:
            image_path.unlink(missing_ok=True)
        raise


@app.patch("/api/submissions/{submission_id}/answers/{answer_id}")
def review_answer(submission_id: str, answer_id: str, payload: ReviewIn):
    with connect() as db:
        answer = db.execute("SELECT a.*,q.type,q.score max_score,q.correct_answer,q.alternatives FROM answers a JOIN questions q ON q.id=a.question_id WHERE a.id=? AND a.submission_id=?", (answer_id, submission_id)).fetchone()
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
        db.execute("UPDATE answers SET student_answer=?,score=?,feedback=?,reviewed=?,needs_review=? WHERE id=?", (
            student_answer, score, feedback, reviewed, needs_review, answer_id,
        ))
        total = db.execute("SELECT COALESCE(SUM(score),0) FROM answers WHERE submission_id=?", (submission_id,)).fetchone()[0]
        db.execute("UPDATE submissions SET score=? WHERE id=?", (total, submission_id))
        return submission_detail(db, submission_id)


@app.post("/api/submissions/{submission_id}/finalize")
def finalize_submission(submission_id: str):
    with connect() as db:
        row = db.execute("SELECT * FROM submissions WHERE id=?", (submission_id,)).fetchone()
        if not row:
            raise HTTPException(404, "批改记录不存在")
        pending = db.execute("SELECT COUNT(*) FROM answers WHERE submission_id=? AND needs_review=1", (submission_id,)).fetchone()[0]
        if pending:
            raise HTTPException(409, f"仍有 {pending} 道题待复核，完成后才能发布成绩")
        db.execute("UPDATE submissions SET status='completed' WHERE id=?", (submission_id,))
        return submission_detail(db, submission_id)


@app.delete("/api/submissions/{submission_id}", status_code=204)
def delete_submission(submission_id: str):
    """删除整份批改记录：答案随外键级联清除，答题卡图片一并删除。"""
    with connect() as db:
        row = db.execute("SELECT image_path FROM submissions WHERE id=?", (submission_id,)).fetchone()
        if not row:
            raise HTTPException(404, "批改记录不存在")
        for path in submission_image_paths(row):
            try:
                (UPLOAD_DIR / path).unlink()
            except OSError:
                pass
        db.execute("DELETE FROM submissions WHERE id=?", (submission_id,))


@app.get("/api/submissions/{submission_id}/image")
def submission_image(submission_id: str, page: int = 1):
    with connect() as db:
        row = db.execute("SELECT image_path FROM submissions WHERE id=?", (submission_id,)).fetchone()
    if not row:
        raise HTTPException(404, "批改记录不存在")
    paths = submission_image_paths(row)
    if not 1 <= page <= len(paths):
        raise HTTPException(404, "答题卡页面不存在")
    if not Path(paths[page - 1]).is_file():
        raise HTTPException(404, "答题卡图片不存在")
    return FileResponse(paths[page - 1])


@app.get("/api/stats")
def stats():
    with connect() as db:
        exam_count = db.execute("SELECT COUNT(*) FROM exams").fetchone()[0]
        submission_count = db.execute("SELECT COUNT(*) FROM submissions").fetchone()[0]
        pending = db.execute("SELECT COUNT(DISTINCT submission_id) FROM answers WHERE needs_review=1").fetchone()[0]
        average = db.execute("""SELECT COALESCE(AVG(CASE WHEN totals.total>0 THEN 100.0*s.score/totals.total ELSE 0 END),0)
            FROM submissions s JOIN (SELECT exam_id,SUM(score) total FROM questions GROUP BY exam_id) totals ON totals.exam_id=s.exam_id""").fetchone()[0]
        return {"examCount": exam_count, "submissionCount": submission_count, "pendingReview": pending, "averageScore": round(average, 1)}


DIST_DIR = RESOURCE_ROOT / "dist"
if DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=DIST_DIR, html=True), name="frontend")
