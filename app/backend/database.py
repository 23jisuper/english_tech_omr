import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from .paths import APP_ROOT

ROOT = APP_ROOT
DATA_DIR = ROOT / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "grading.db"


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return uuid.uuid4().hex


@contextmanager
def connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init_db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS exams (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
            rubric TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS questions (
            id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
            number INTEGER NOT NULL, section TEXT NOT NULL, type TEXT NOT NULL,
            score REAL NOT NULL, correct_answer TEXT NOT NULL DEFAULT '',
            alternatives TEXT NOT NULL DEFAULT '[]', UNIQUE(exam_id, number)
        );
        CREATE TABLE IF NOT EXISTS submissions (
            id TEXT PRIMARY KEY, exam_id TEXT NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
            student_name TEXT NOT NULL, image_path TEXT NOT NULL, status TEXT NOT NULL,
            score REAL NOT NULL DEFAULT 0, ai_score REAL NOT NULL DEFAULT 0,
            mode TEXT NOT NULL, created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS answers (
            id TEXT PRIMARY KEY, submission_id TEXT NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
            question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
            student_answer TEXT NOT NULL DEFAULT '', score REAL NOT NULL DEFAULT 0,
            confidence REAL NOT NULL DEFAULT 0, feedback TEXT NOT NULL DEFAULT '',
            needs_review INTEGER NOT NULL DEFAULT 1, reviewed INTEGER NOT NULL DEFAULT 0,
            detail TEXT NOT NULL DEFAULT '{}'
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY, value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sheets (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, template_key TEXT NOT NULL,
            filename TEXT NOT NULL, page_count INTEGER NOT NULL,
            validation TEXT NOT NULL DEFAULT '{}', is_builtin INTEGER NOT NULL DEFAULT 0,
            active INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
            bubble_spec TEXT
        );
        """)
        try:
            db.execute("ALTER TABLE sheets ADD COLUMN bubble_spec TEXT")
        except sqlite3.OperationalError:
            pass  # 列已存在
        if db.execute("SELECT COUNT(*) FROM sheets").fetchone()[0] == 0:
            db.execute(
                "INSERT INTO sheets VALUES (?,?,?,?,?,?,?,?,?,NULL)",
                ("builtin-standard-v1", "英语标准答题卡 v1", "english-standard-v1", "", 1,
                 json.dumps({"ok": True, "builtin": True, "pages": [], "issues": []}, ensure_ascii=False),
                 1, 1, now_iso()),
            )
        # 内置模板 v2 幂等预置（老库升级也能看到），不改变当前激活模板。
        db.execute(
            "INSERT OR IGNORE INTO sheets VALUES (?,?,?,?,?,?,?,?,?,NULL)",
            ("builtin-standard-v2", "英语期中答题卡 v2", "english-standard-v2", "", 1,
             json.dumps({"ok": True, "builtin": True, "pages": [], "issues": []}, ensure_ascii=False),
             1, 0, now_iso()),
        )
        if db.execute("SELECT COUNT(*) FROM exams").fetchone()[0] == 0:
            seed_demo(db)
        db.execute("""
            UPDATE questions SET section=CASE type
                WHEN 'single' THEN '一、选择题'
                WHEN 'multiple' THEN '一、选择题'
                WHEN 'fill' THEN '二、填空题'
                WHEN 'essay' THEN '三、书面表达'
                ELSE section END
        """)
        try:
            db.execute("ALTER TABLE answers ADD COLUMN detail TEXT NOT NULL DEFAULT '{}'")
        except sqlite3.OperationalError:
            pass  # 列已存在


def seed_demo(db):
    exam_id = new_id()
    db.execute(
        "INSERT INTO exams VALUES (?,?,?,?,?)",
        (exam_id, "2026 春季英语阶段测试", "八年级英语 · 标准答题卡演示", "内容 30%，语言 40%，结构 20%，书写 10%。跑题或字数不足需人工复核。", now_iso()),
    )
    questions = [
        (1, "听力理解", "single", 5, "A", []),
        (2, "听力理解", "single", 5, "C", []),
        (3, "完形填空", "single", 10, "B", []),
        (4, "完形填空", "single", 10, "D", []),
        (5, "阅读理解", "multiple", 15, "ACD", []),
        (6, "词汇运用", "fill", 15, "important", ["significant"]),
        (7, "词汇运用", "fill", 15, "take part in", ["participate in"]),
        (8, "书面表达", "essay", 25, "", []),
    ]
    for number, section, kind, score, answer, alternatives in questions:
        db.execute(
            "INSERT INTO questions VALUES (?,?,?,?,?,?,?,?)",
            (new_id(), exam_id, number, section, kind, score, answer, json.dumps(alternatives, ensure_ascii=False)),
        )


def get_setting(key, default=None):
    with connect() as db:
        row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        return row["value"] if row else default


def save_settings(values):
    with connect() as db:
        db.executemany(
            "INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            list(values.items()),
        )
