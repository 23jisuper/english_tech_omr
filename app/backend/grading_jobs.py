"""后台批改任务：提交即返回，识别在线程池中执行。"""
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .config import get
from .database import connect, new_id, now_iso
from .grading import clamp_essay_score, grade_objective
from .omr_service import recognize_standard_choices
from . import sheets as sheets_module

log = logging.getLogger("uvicorn.error")

_grading_cfg = get("app", "grading", default={}) or {}
if not isinstance(_grading_cfg, dict):
    _grading_cfg = {}
MAX_WORKERS = max(1, int(_grading_cfg.get("max_workers", 2)))
QUEUE_LIMIT = max(1, int(_grading_cfg.get("queue_limit", 50)))

_EXECUTOR = ThreadPoolExecutor(max_workers=MAX_WORKERS, thread_name_prefix="grading")

_MIME_BY_SUFFIX = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}


def enqueue(submission_id: str) -> None:
    _EXECUTOR.submit(_run_safely, submission_id)


def queue_depth() -> int:
    with connect() as db:
        return db.execute(
            "SELECT COUNT(*) AS total FROM submissions WHERE status IN ('pending','grading')"
        ).fetchone()["total"]


def reset_interrupted() -> None:
    with connect() as db:
        interrupted = db.execute(
            "UPDATE submissions SET status='failed', progress=0, finished_at=%s,"
            " error_message='服务重启导致批改中断，请点击重试' WHERE status='grading' RETURNING id",
            (now_iso(),),
        ).fetchall()
        pending = db.execute("SELECT id FROM submissions WHERE status='pending'").fetchall()
    for row in interrupted:
        log.warning("批改任务因服务重启被标记失败：%s", row["id"])
    for row in pending:
        enqueue(row["id"])


def _run_safely(submission_id: str) -> None:
    try:
        _run(submission_id)
    except Exception as exc:
        log.exception("批改任务 %s 出现未捕获异常", submission_id)
        _mark_failed(submission_id, f"批改异常：{exc}")


def _mark_failed(submission_id: str, message: str) -> None:
    try:
        with connect() as db:
            db.execute(
                "UPDATE submissions SET status='failed', progress=0, error_message=%s, finished_at=%s WHERE id=%s",
                (str(message)[:500], now_iso(), submission_id),
            )
    except Exception:
        log.exception("写入批改失败状态出错：%s", submission_id)


def _set_progress(submission_id: str, value: int) -> None:
    try:
        with connect() as db:
            db.execute("UPDATE submissions SET progress=%s WHERE id=%s", (value, submission_id))
    except Exception:
        log.warning("更新批改进度失败：%s", submission_id)


def _image_paths(raw_path: str) -> list[str]:
    if raw_path.startswith("["):
        try:
            paths = json.loads(raw_path)
            if isinstance(paths, list):
                return [str(path) for path in paths]
        except json.JSONDecodeError:
            pass
    return [raw_path]


def _run(submission_id: str) -> None:
    with connect() as db:
        claimed = db.execute(
            """
            UPDATE submissions
            SET status='grading', progress=5, error_message='', started_at=%s, finished_at=''
            WHERE id=%s AND status IN ('pending','failed')
            RETURNING *
            """,
            (now_iso(), submission_id),
        ).fetchone()
        if not claimed:
            return
        exam = db.execute("SELECT * FROM exams WHERE id=%s", (claimed["exam_id"],)).fetchone()
        questions = db.execute(
            "SELECT * FROM questions WHERE exam_id=%s ORDER BY number", (claimed["exam_id"],)
        ).fetchall()

    if not exam:
        _mark_failed(submission_id, "试卷已被删除，无法继续批改")
        return
    if not questions:
        _mark_failed(submission_id, "试卷还没有题目，无法继续批改")
        return

    pages: list[tuple[bytes, str]] = []
    for path in _image_paths(claimed["image_path"]):
        file = Path(path)
        if not file.is_file():
            _mark_failed(submission_id, "答题卡图片不存在，请重新上传")
            return
        pages.append((file.read_bytes(), _MIME_BY_SUFFIX.get(file.suffix.lower(), "image/jpeg")))
    if not pages:
        _mark_failed(submission_id, "答题卡图片不存在，请重新上传")
        return

    sheet_id = claimed.get("sheet_id") or ""
    spec = sheets_module.resolve_template_spec(sheet_id) if sheet_id else None
    if spec is None:
        _mark_failed(submission_id, "答题卡模板已删除或未标定，无法继续批改")
        return

    _set_progress(submission_id, 20)
    choices = [question for question in questions if question["type"] in {"single", "multiple"}]
    try:
        result_map = recognize_standard_choices(pages, choices, spec=spec)
    except (RuntimeError, ValueError) as exc:
        _mark_failed(submission_id, str(exc))
        return
    _set_progress(submission_id, 80)

    total = 0.0
    with connect() as db:
        current = db.execute("SELECT status FROM submissions WHERE id=%s", (submission_id,)).fetchone()
        if not current or current["status"] != "grading":
            return
        db.execute("DELETE FROM answers WHERE submission_id=%s", (submission_id,))
        for question in questions:
            result = result_map.get(question["number"], {})
            answer = str(result.get("answer") or "").strip()
            try:
                confidence = max(0.0, min(1.0, float(result.get("confidence", 0))))
            except (TypeError, ValueError):
                confidence = 0.0
            if question["type"] == "essay":
                score = clamp_essay_score(result.get("score"), question["score"])
                rule_feedback = ""
            else:
                score, rule_feedback = grade_objective(question, answer)
            feedback = str(result.get("feedback") or rule_feedback if question["type"] != "essay" else result.get("feedback") or "请教师复核作文评分。")
            if not result:
                if question["type"] in {"single", "multiple"}:
                    feedback = "本地 OMR 未能识别该题，请对照原图人工录入。"
                else:
                    feedback = "该题未自动评分，请人工录入。"
            needs_review = confidence < float(get("app", "review_confidence", default=0.8)) or not answer or question["type"] == "essay"
            detail = json.dumps(result.get("detail") or {}, ensure_ascii=False)
            db.execute(
                "INSERT INTO answers VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                (new_id(), submission_id, question["id"], answer, score, confidence,
                 feedback, int(needs_review), 0, detail),
            )
            total += score
        db.execute(
            "UPDATE submissions SET status='reviewing', progress=100, score=%s, ai_score=%s, mode=%s, finished_at=%s WHERE id=%s",
            (total, total, "live", now_iso(), submission_id),
        )
