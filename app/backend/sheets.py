"""答题卡模板管理：导入 PDF/图片 → 渲染预览 → 定位标校验 → 可视化标定 → 存储。

"符合要求"的判定（每次导入自动执行）：
- 页数不超过上传上限（config app.upload.max_pages）
- 每页尺寸不低于 OMR 最低要求（config omr.image）
- 每页四角定位标（fiducial markers）检出 ≥ 4 —— 定位标是仿射对齐的前提，
  复用 omr.geometry 的锚点检测。

选择题识别强制走本地 OMR：内置模板使用硬编码坐标；导入的自定义模板必须先在
前端完成可视化标定（四角定位标 + 各题选项气泡坐标，存入 bubble_spec 列），
未标定的模板不允许用于批改。
"""
import json
import shutil
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

from .config import get
from .database import connect, new_id, now_iso

SHEETS_DIR = Path(__file__).resolve().parent.parent / "data" / "sheets"
MAX_SHEET_FILE_MB = 30
MAX_SHEET_FILE_SIZE = MAX_SHEET_FILE_MB * 1024 * 1024
ALLOWED_SUFFIXES = (".pdf", ".png", ".jpg", ".jpeg", ".webp")


def _sheet_dir(sheet_id: str) -> Path:
    return SHEETS_DIR / sheet_id


def _render_pdf(content: bytes, max_pages: int) -> list[bytes]:
    try:
        import fitz  # PyMuPDF
    except ImportError as exc:
        raise ValueError("服务端缺少 PDF 渲染组件，请安装：pip install PyMuPDF") from exc
    try:
        doc = fitz.open(stream=content, filetype="pdf")
    except Exception as exc:
        raise ValueError(f"无法解析 PDF 文件：{exc}") from exc
    if doc.page_count < 1:
        raise ValueError("PDF 至少需要一页")
    if doc.page_count > max_pages:
        raise ValueError(f"答题卡最多 {max_pages} 页，收到 {doc.page_count} 页")
    pages = [page.get_pixmap(dpi=150).tobytes("png") for page in doc]
    doc.close()
    return pages


def _validate_page(png: bytes) -> dict:
    image = Image.open(BytesIO(png))
    width, height = image.size
    gray = ImageOps.grayscale(image)
    detect_width = int(get("omr", "anchors", "detect_max_width", default=900))
    if gray.width > detect_width:
        gray = gray.resize((detect_width, round(gray.height * detect_width / gray.width)))
    from .omr.geometry import _find_anchors
    try:
        anchor_count = len(_find_anchors(gray))
    except ValueError:
        anchor_count = 0  # 定位标缺失/不可见：无法仿射对齐，如实报告
    min_width = int(get("omr", "image", "min_width", default=500))
    min_height = int(get("omr", "image", "min_height", default=700))
    issues = []
    if width < min_width or height < min_height:
        issues.append(f"尺寸 {width}×{height} 低于 OMR 最低要求 {min_width}×{min_height}")
    if anchor_count < 4:
        issues.append(f"定位标检出 {anchor_count}/4，无法完成仿射对齐（请确认是带黑色角标的答题卡）")
    return {"width": width, "height": height, "anchors": anchor_count, "ok": not issues, "issues": issues}


def sheet_row(row) -> dict:
    try:
        validation = json.loads(row["validation"] or "{}")
    except json.JSONDecodeError:
        validation = {}
    page_count = row["page_count"]
    return {
        "id": row["id"], "name": row["name"], "templateKey": row["template_key"],
        "filename": row["filename"], "pageCount": page_count,
        "isBuiltin": bool(row["is_builtin"]), "active": bool(row["active"]),
        "createdAt": row["created_at"], "validation": validation,
        "calibrated": bool(row["is_builtin"]) or bool(row["bubble_spec"]),
        "previewUrls": [f"/api/sheets/{row['id']}/preview?page={page}" for page in range(1, page_count + 1)],
    }


def list_sheets() -> list[dict]:
    with connect() as db:
        rows = db.execute("SELECT * FROM sheets ORDER BY is_builtin DESC, created_at DESC").fetchall()
        return [sheet_row(row) for row in rows]


def get_sheet(sheet_id: str) -> dict | None:
    with connect() as db:
        row = db.execute("SELECT * FROM sheets WHERE id=?", (sheet_id,)).fetchone()
        return sheet_row(row) if row else None


def active_sheet() -> dict | None:
    with connect() as db:
        row = db.execute("SELECT * FROM sheets WHERE active=1").fetchone()
        return sheet_row(row) if row else None


def import_sheet(name: str, filename: str, content: bytes) -> dict:
    if not name.strip():
        name = Path(filename).stem or "未命名答题卡"
    lower = (filename or "").lower()
    if not lower.endswith(ALLOWED_SUFFIXES):
        raise ValueError("仅支持 PDF、PNG、JPG、WEBP 格式的答题卡文件")
    max_pages = int(get("app", "upload", "max_pages", default=6))
    pages = _render_pdf(content, max_pages) if lower.endswith(".pdf") else [content]
    reports = []
    for png in pages:
        try:
            reports.append(_validate_page(png))
        except Exception as exc:  # 校验环节失败不阻断导入，结果如实记录
            reports.append({"width": None, "height": None, "anchors": 0, "ok": False, "issues": [f"页面校验失败：{exc}"]})
    issues = [issue for report in reports for issue in report["issues"]]
    validation = {"ok": not issues, "pages": reports, "issues": issues}
    sheet_id = new_id()
    folder = _sheet_dir(sheet_id)
    folder.mkdir(parents=True, exist_ok=True)
    for index, png in enumerate(pages, start=1):
        (folder / f"page-{index}.png").write_bytes(png)
    with connect() as db:
        db.execute(
            "INSERT INTO sheets VALUES (?,?,?,?,?,?,0,0,?,NULL)",
            (sheet_id, name.strip(), "custom", filename, len(pages),
             json.dumps(validation, ensure_ascii=False), now_iso()),
        )
    return get_sheet(sheet_id)


def activate_sheet(sheet_id: str) -> dict:
    with connect() as db:
        if not db.execute("SELECT id FROM sheets WHERE id=?", (sheet_id,)).fetchone():
            raise ValueError("答题卡模板不存在")
        db.execute("UPDATE sheets SET active = CASE WHEN id=? THEN 1 ELSE 0 END", (sheet_id,))
    return get_sheet(sheet_id)


def delete_sheet(sheet_id: str) -> None:
    with connect() as db:
        row = db.execute("SELECT * FROM sheets WHERE id=?", (sheet_id,)).fetchone()
        if not row:
            raise ValueError("答题卡模板不存在")
        if row["is_builtin"]:
            raise PermissionError("内置标准答题卡不可删除")
        db.execute("DELETE FROM sheets WHERE id=?", (sheet_id,))
    shutil.rmtree(_sheet_dir(sheet_id), ignore_errors=True)


def read_preview(sheet_id: str, page: int) -> bytes | None:
    path = _sheet_dir(sheet_id) / f"page-{page}.png"
    return path.read_bytes() if path.exists() else None


_VALID_OPTIONS = set("ABCDEFG")


def _validate_bubble_spec(spec) -> dict:
    """校验前端提交的标定数据结构，通过后返回规范化字典。"""
    if not isinstance(spec, dict):
        raise ValueError("标定数据格式不正确")
    anchors = spec.get("anchors")
    if not isinstance(anchors, list) or len(anchors) != 4:
        raise ValueError("标定数据必须包含 4 个定位标坐标（左上、右上、左下、右下）")
    try:
        normalized_anchors = [[float(x), float(y)] for x, y in anchors]
    except (TypeError, ValueError) as exc:
        raise ValueError("定位标坐标必须是数值") from exc
    (tl_x, tl_y), (tr_x, tr_y), (bl_x, bl_y), (br_x, br_y) = normalized_anchors
    if not (tl_x < tr_x and bl_x < br_x and tl_y < bl_y and tr_y < br_y):
        raise ValueError("定位标顺序不正确，请按 左上→右上→左下→右下 的顺序标定")
    raw_questions = spec.get("questions")
    if not isinstance(raw_questions, dict) or not raw_questions:
        raise ValueError("标定数据必须包含至少一道选择题的气泡坐标")
    questions: dict[str, dict] = {}
    for number, item in raw_questions.items():
        try:
            number = int(number)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"题号 {number!r} 不是有效整数") from exc
        if number < 1:
            raise ValueError(f"题号 {number} 无效")
        bubbles = item.get("bubbles") if isinstance(item, dict) else None
        if not isinstance(bubbles, list) or not 2 <= len(bubbles) <= 7:
            raise ValueError(f"第 {number} 题的选项气泡数量须在 2~7 个之间")
        normalized_bubbles = []
        for bubble in bubbles:
            option = str(bubble.get("option", ""))
            if option not in _VALID_OPTIONS:
                raise ValueError(f"第 {number} 题的选项 {option!r} 无效（应为 A~G）")
            try:
                normalized_bubbles.append({
                    "option": option,
                    "x": float(bubble["x"]), "y": float(bubble["y"]),
                    "width": float(bubble["width"]), "height": float(bubble["height"]),
                })
            except (KeyError, TypeError, ValueError) as exc:
                raise ValueError(f"第 {number} 题选项 {option} 的坐标数据不完整") from exc
        questions[str(number)] = {"bubbles": normalized_bubbles}
    return {"anchors": normalized_anchors, "questions": questions}


def read_calibration(sheet_id: str) -> dict | None:
    """返回模板的标定数据；内置模板或未标定的自定义模板返回 None。"""
    with connect() as db:
        row = db.execute("SELECT bubble_spec, is_builtin FROM sheets WHERE id=?", (sheet_id,)).fetchone()
    if row is None or row["is_builtin"]:
        return None
    try:
        return json.loads(row["bubble_spec"]) if row["bubble_spec"] else None
    except json.JSONDecodeError:
        return None


def save_calibration(sheet_id: str, spec) -> dict:
    """保存可视化标定结果（覆盖旧数据）。内置模板不可标定。"""
    with connect() as db:
        row = db.execute("SELECT is_builtin FROM sheets WHERE id=?", (sheet_id,)).fetchone()
        if row is None:
            raise ValueError("答题卡模板不存在")
        if row["is_builtin"]:
            raise PermissionError("内置标准模板已自带坐标，无需标定")
    normalized = _validate_bubble_spec(spec)
    normalized["templateName"] = get_sheet(sheet_id)["name"]
    with connect() as db:
        db.execute("UPDATE sheets SET bubble_spec=? WHERE id=?",
                   (json.dumps(normalized, ensure_ascii=False), sheet_id))
    return get_sheet(sheet_id)
