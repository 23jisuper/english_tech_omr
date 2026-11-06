import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from backend import database, main

ROOT = Path(__file__).resolve().parents[3]
page_1 = ROOT / "reference" / "template-preview" / "page-001.png"
page_2 = ROOT / "reference" / "template-preview" / "page-002.png"

with tempfile.TemporaryDirectory() as temporary:
    old_db = database.DB_PATH
    old_upload = main.UPLOAD_DIR
    try:
        database.DB_PATH = Path(temporary) / "live-test.db"
        main.UPLOAD_DIR = Path(temporary) / "uploads"
        main.UPLOAD_DIR.mkdir()
        database.init_db()
        client = TestClient(main.app)
        exam = client.get("/api/exams").json()[0]
        response = client.post(
            f"/api/exams/{exam['id']}/submissions",
            data={"student_name": "真实多页链路测试"},
            files=[
                ("files", (page_1.name, page_1.read_bytes(), "image/png")),
                ("files", (page_2.name, page_2.read_bytes(), "image/png")),
            ],
        )
        print("HTTP", response.status_code)
        if response.status_code != 201:
            print(response.json())
            raise SystemExit(1)
        detail = response.json()
        print({
            "mode": detail["mode"],
            "pages": len(detail["imageUrls"]),
            "answers": len(detail["answers"]),
            "recognized": sum(bool(answer["studentAnswer"]) for answer in detail["answers"]),
            "secondPageReadable": client.get(detail["imageUrls"][1]).status_code == 200,
        })
    finally:
        database.DB_PATH = old_db
        main.UPLOAD_DIR = old_upload
