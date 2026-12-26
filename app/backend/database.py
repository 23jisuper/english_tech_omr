"""数据库访问：PostgreSQL 连接池 + 建表 / 种子数据。"""
import os
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from dotenv import load_dotenv
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from .demo_data import (
    DEMO_ANSWERS, DEMO_EXAM_DESCRIPTION, DEMO_EXAM_NAME, DEMO_QUESTION_SCORE, DEMO_SHEET_KEY,
)
from .paths import APP_ROOT

ROOT = APP_ROOT
DATA_DIR = ROOT / "data"
UPLOAD_DIR = DATA_DIR / "uploads"

load_dotenv(ROOT / ".env")

DB_WAIT_SECONDS = int(os.getenv("DB_WAIT_SECONDS", "60"))
DB_WAIT_INTERVAL = 2.0

SCHEMA = """
CREATE TABLE IF NOT EXISTS exams (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    rubric TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS questions (
    id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    number INTEGER NOT NULL, section TEXT NOT NULL, type TEXT NOT NULL,
    score DOUBLE PRECISION NOT NULL, correct_answer TEXT NOT NULL DEFAULT '',
    alternatives TEXT NOT NULL DEFAULT '[]', UNIQUE(exam_id, number)
);
CREATE TABLE IF NOT EXISTS submissions (
    id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
    student_name TEXT NOT NULL, image_path TEXT NOT NULL, status TEXT NOT NULL,
    score DOUBLE PRECISION NOT NULL DEFAULT 0, ai_score DOUBLE PRECISION NOT NULL DEFAULT 0,
    mode TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS answers (
    id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    student_answer TEXT NOT NULL DEFAULT '', score DOUBLE PRECISION NOT NULL DEFAULT 0,
    confidence DOUBLE PRECISION NOT NULL DEFAULT 0, feedback TEXT NOT NULL DEFAULT '',
    needs_review INTEGER NOT NULL DEFAULT 1, reviewed INTEGER NOT NULL DEFAULT 0,
    detail TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY, value TEXT NOT NULL
)
"""

INDEXES = """
CREATE INDEX IF NOT EXISTS idx_questions_exam ON questions(exam_id);
CREATE INDEX IF NOT EXISTS idx_submissions_exam ON submissions(exam_id);
CREATE INDEX IF NOT EXISTS idx_submissions_created ON submissions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_answers_submission ON answers(submission_id);
CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id);
"""

_POOL: ConnectionPool | None = None

MIGRATIONS = """
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS sheet_id TEXT NOT NULL DEFAULT '';
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS progress INTEGER NOT NULL DEFAULT 0;
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS error_message TEXT NOT NULL DEFAULT '';
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS started_at TEXT NOT NULL DEFAULT '';
ALTER TABLE submissions ADD COLUMN IF NOT EXISTS finished_at TEXT NOT NULL DEFAULT '';
ALTER TABLE exams ADD COLUMN IF NOT EXISTS sheet_id TEXT NOT NULL DEFAULT '';
"""


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return uuid.uuid4().hex


def _conninfo() -> str:
    database_url = os.getenv("DATABASE_URL", "").strip()
    if database_url:
        return database_url
    # libpq 自己读取 PGHOST / PGPASSWORD 等变量，密码含特殊字符也不会破坏连接串
    if os.getenv("PGHOST"):
        return ""
    raise RuntimeError(
        "缺少数据库配置：请设置 DATABASE_URL，或使用 PGHOST / PGPASSWORD 等环境变量"
    )


def get_pool() -> ConnectionPool:
    global _POOL
    if _POOL is None:
        _POOL = ConnectionPool(
            _conninfo(),
            min_size=1,
            max_size=int(os.getenv("DATABASE_POOL_SIZE", "10")),
            timeout=30,
            # 取连接前探活，数据库重启后旧连接被丢弃而不是抛错
            check=ConnectionPool.check_connection,
            kwargs={"row_factory": dict_row},
            open=False,
        )
        _POOL.open()
    return _POOL


@contextmanager
def connect():
    with get_pool().connection() as conn:
        yield conn


def _execute_script(db, script: str) -> None:
    for statement in script.split(";"):
        if statement.strip():
            db.execute(statement)


def wait_for_db() -> None:
    deadline = time.monotonic() + DB_WAIT_SECONDS
    last_error: Exception | None = None
    while time.monotonic() < deadline:
        try:
            with connect() as db:
                db.execute("SELECT 1")
            return
        except Exception as exc:
            last_error = exc
            time.sleep(DB_WAIT_INTERVAL)
    hint = ""
    if "password authentication failed" in str(last_error):
        # POSTGRES_PASSWORD 只在数据卷首次初始化时写入，之后改 .env 不会同步
        hint = (
            "\n提示：数据库里的密码与 .env 不一致。改过 POSTGRES_PASSWORD 后，"
            "需 docker compose down -v 清卷重建，或进 db 容器执行 "
            "ALTER ROLE grading WITH PASSWORD '新密码' 同步。"
        )
    raise RuntimeError(f"数据库连接失败（等待 {DB_WAIT_SECONDS}s）：{last_error}{hint}")


def init_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    wait_for_db()
    with connect() as db:
        _execute_script(db, SCHEMA)
        _execute_script(db, INDEXES)
        _execute_script(db, MIGRATIONS)
        if db.execute("SELECT COUNT(*) AS total FROM exams").fetchone()["total"] == 0:
            seed_demo(db)
        db.execute("""
            UPDATE questions SET section=CASE type
                WHEN 'single' THEN '一、选择题'
                WHEN 'multiple' THEN '一、选择题'
                WHEN 'fill' THEN '二、填空题'
                WHEN 'essay' THEN '三、书面表达'
                ELSE section END
        """)


def seed_demo(db):
    exam_id = new_id()
    db.execute(
        "INSERT INTO exams (id, name, description, rubric, created_at, sheet_id) VALUES (%s,%s,%s,%s,%s,%s)",
        (
            exam_id, DEMO_EXAM_NAME, DEMO_EXAM_DESCRIPTION, "", now_iso(), DEMO_SHEET_KEY,
        ),
    )
    for number, answer in DEMO_ANSWERS.items():
        db.execute(
            "INSERT INTO questions VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
            (new_id(), exam_id, number, "一、选择题", "single", DEMO_QUESTION_SCORE, answer, "[]"),
        )
