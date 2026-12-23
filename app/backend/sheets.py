"""答题卡模板管理：导入、预览、标定与文件存储。"""
import json
import os
import re
import shutil
import uuid
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

from .config import get
from .omr.spec import TemplateSpec, parse_template_spec, spec_to_dict
from .paths import APP_ROOT

SHEETS_DIR = APP_ROOT / "data" / "sheets"
TEMPLATE_FILE = "template.json"
ACTIVE_FILE = "active.json"
SEED_MARKER = ".seeded"
MAX_SHEET_FILE_MB = 30
MAX_SHEET_FILE_SIZE = MAX_SHEET_FILE_MB * 1024 * 1024
MAX_JSON_FILE_MB = 5
MAX_JSON_FILE_SIZE = MAX_JSON_FILE_MB * 1024 * 1024
ALLOWED_SUFFIXES = (".pdf", ".png", ".jpg", ".jpeg", ".webp")
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_id() -> str:
    return uuid.uuid4().hex


def _sheet_dir(sheet_id: str) -> Path:
    if not isinstance(sheet_id, str) or not _SAFE_ID.fullmatch(sheet_id):
        raise ValueError("答题卡模板标识无效")
    return SHEETS_DIR / sheet_id


def _active_path() -> Path:
    return SHEETS_DIR / ACTIVE_FILE


def _atomic_write(path: Path, text: str) -> None:
    temp = path.with_name(f"{path.name}.{uuid.uuid4().hex}.tmp")
    temp.write_text(text, encoding="utf-8")
    os.replace(temp, path)


def _write_meta(meta: dict) -> None:
    folder = _sheet_dir(str(meta["id"]))
    folder.mkdir(parents=True, exist_ok=True)
    _atomic_write(folder / TEMPLATE_FILE, json.dumps(meta, ensure_ascii=False, indent=2))


def _preview_files(folder: Path) -> list[Path]:
    files = []
    for path in folder.glob("page-*.png"):
        match = re.fullmatch(r"page-(\d+)\.png", path.name)
        if match:
            files.append((int(match.group(1)), path))
    return [path for _, path in sorted(files)]


def _broken_meta(folder: Path, issue: str) -> dict:
    return {
        "id": folder.name,
        "name": f"损坏的模板（{folder.name}）",
        "sourceFilename": "",
        "pageCount": max(1, len(_preview_files(folder))),
        "createdAt": "",
        "validation": {"ok": False, "pages": [], "issues": [issue]},
        "spec": None,
    }


def _read_meta(folder: Path) -> dict | None:
    path = folder / TEMPLATE_FILE
    if not path.is_file():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        return _broken_meta(folder, f"template.json 读取失败：{exc}")
    if not isinstance(data, dict):
        return _broken_meta(folder, "template.json 不是有效的对象")
    data["id"] = folder.name
    data.setdefault("name", folder.name)
    data.setdefault("sourceFilename", "")
    data.setdefault("pageCount", max(1, len(_preview_files(folder))))
    data.setdefault("createdAt", "")
    data.setdefault("validation", {"ok": True, "pages": [], "issues": []})
    return data


def _read_active_id() -> str:
    path = _active_path()
    if not path.is_file():
        return ""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return ""
    return str(data.get("id") or "") if isinstance(data, dict) else ""


def _write_active(sheet_id: str) -> None:
    SHEETS_DIR.mkdir(parents=True, exist_ok=True)
    _atomic_write(_active_path(), json.dumps({"id": sheet_id}, ensure_ascii=False))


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
        anchor_count = 0
    min_width = int(get("omr", "image", "min_width", default=500))
    min_height = int(get("omr", "image", "min_height", default=700))
    issues = []
    if width < min_width or height < min_height:
        issues.append(f"尺寸 {width}×{height} 低于 OMR 最低要求 {min_width}×{min_height}")
    if anchor_count < 4:
        issues.append(f"定位标检出 {anchor_count}/4，无法完成仿射对齐（请确认是带黑色角标的答题卡）")
    return {"width": width, "height": height, "anchors": anchor_count, "ok": not issues, "issues": issues}


def ensure_store() -> None:
    SHEETS_DIR.mkdir(parents=True, exist_ok=True)
    marker = SHEETS_DIR / SEED_MARKER
    if marker.exists():
        return
    from .omr.registry import SEED_TEMPLATES, preview_pages

    first_id = ""
    for spec in SEED_TEMPLATES.values():
        try:
            folder = _sheet_dir(spec.key)
        except ValueError:
            continue
        if folder.exists():
            if not first_id:
                first_id = spec.key
            continue
        normalized = spec_to_dict(spec)
        normalized["name"] = spec.label or spec.name
        normalized["label"] = spec.label or spec.name
        previews = preview_pages(spec.key)
        _write_meta({
            "id": spec.key,
            "name": spec.label or spec.name,
            "sourceFilename": "",
            "pageCount": max(1, len(spec.pages), len(previews)),
            "createdAt": _now_iso(),
            "validation": {"ok": True, "pages": [], "issues": [], "source": "seed"},
            "spec": normalized,
            "public": True,
        })
        for index, path in enumerate(previews, start=1):
            shutil.copyfile(path, folder / f"page-{index}.png")
        if not first_id:
            first_id = spec.key
    marker.write_text(_now_iso(), encoding="utf-8")
    if first_id and not _read_active_id():
        _write_active(first_id)


def sheet_row(meta: dict, active_id: str = "") -> dict:
    try:
        folder = _sheet_dir(str(meta["id"]))
    except ValueError:
        folder = SHEETS_DIR / str(meta["id"])
    previews = _preview_files(folder) if folder.is_dir() else []
    try:
        page_count = max(1, int(meta.get("pageCount") or len(previews) or 1))
    except (TypeError, ValueError):
        page_count = max(1, len(previews) or 1)
    return {
        "id": meta["id"], "name": meta["name"], "templateKey": meta["id"],
        "filename": meta.get("sourceFilename") or "", "pageCount": page_count,
        "active": meta["id"] == active_id,
        "createdAt": str(meta.get("createdAt") or ""), "validation": meta.get("validation") or {},
        "calibrated": bool(meta.get("spec")),
        "previewUrls": [f"/api/sheets/{meta['id']}/preview?page={page}" for page in range(1, len(previews) + 1)],
    }


def list_sheets() -> list[dict]:
    if not SHEETS_DIR.is_dir():
        return []
    active_id = _read_active_id()
    items = []
    for folder in SHEETS_DIR.iterdir():
        if not folder.is_dir():
            continue
        meta = _read_meta(folder)
        if meta is None:
            continue
        items.append(sheet_row(meta, active_id))
    return sorted(items, key=lambda item: item["createdAt"], reverse=True)


def get_sheet(sheet_id: str) -> dict | None:
    try:
        folder = _sheet_dir(sheet_id)
    except ValueError:
        return None
    if not folder.is_dir():
        return None
    meta = _read_meta(folder)
    return sheet_row(meta, _read_active_id()) if meta else None


def active_sheet() -> dict | None:
    active_id = _read_active_id()
    return get_sheet(active_id) if active_id else None


def import_sheet(name: str, filename: str, content: bytes) -> dict:
    if not name.strip():
        name = Path(filename).stem or "未命名答题卡"
    lower = (filename or "").lower()
    if not lower.endswith(ALLOWED_SUFFIXES):
        raise ValueError("仅支持 PDF、PNG、JPG、WEBP 格式的答题卡文件")
    max_pages = int(get("app", "upload", "max_pages", default=6))
    pages = _render_pdf(content, max_pages) if lower.endswith(".pdf") else [content]
    return import_sheet_pages(name, pages, source=filename)


def import_sheet_pages(name: str, pages: list[bytes], source: str = "") -> dict:
    if not pages:
        raise ValueError("没有可用的答题卡页面")
    max_pages = int(get("app", "upload", "max_pages", default=6))
    pages = pages[:max_pages]
    reports = []
    for png in pages:
        try:
            reports.append(_validate_page(png))
        except Exception as exc:
            reports.append({"width": None, "height": None, "anchors": 0, "ok": False, "issues": [f"页面校验失败：{exc}"]})
    issues = [issue for report in reports for issue in report["issues"]]
    validation = {"ok": not issues, "pages": reports, "issues": issues}
    sheet_id = _new_id()
    folder = _sheet_dir(sheet_id)
    folder.mkdir(parents=True, exist_ok=True)
    for index, png in enumerate(pages, start=1):
        (folder / f"page-{index}.png").write_bytes(png)
    _write_meta({
        "id": sheet_id,
        "name": name.strip() or "未命名答题卡",
        "sourceFilename": source or "pages",
        "pageCount": len(pages),
        "createdAt": _now_iso(),
        "validation": validation,
        "spec": None,
    })
    return get_sheet(sheet_id)


def import_sheet_json(name: str, filename: str, content: bytes) -> dict:
    if not (filename or "").lower().endswith(".json"):
        raise ValueError("请选择 .json 格式的模板文件")
    try:
        data = json.loads(content.decode("utf-8-sig"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError(f"模板 JSON 解析失败：{exc}") from exc
    if not isinstance(data, dict):
        raise ValueError("模板 JSON 必须是对象")
    sheet_id = _new_id()
    payload = dict(data)
    payload.pop("key", None)
    try:
        spec = parse_template_spec(payload, key=sheet_id)
    except ValueError as exc:
        raise ValueError(f"模板 JSON 无效：{exc}") from exc
    sheet_name = (name or spec.name or Path(filename).stem).strip()
    normalized = spec_to_dict(spec)
    normalized["name"] = sheet_name
    normalized["label"] = sheet_name
    _write_meta({
        "id": sheet_id,
        "name": sheet_name,
        "sourceFilename": filename,
        "pageCount": max(1, len(normalized["pages"])),
        "createdAt": _now_iso(),
        "validation": {"ok": True, "pages": [], "issues": [], "imported": True},
        "spec": normalized,
        "public": False,
    })
    return get_sheet(sheet_id)


def export_sheet(sheet_id: str) -> tuple[str, dict]:
    sheet = get_sheet(sheet_id)
    if sheet is None:
        raise ValueError("答题卡模板不存在")
    spec = resolve_template_spec(sheet_id)
    if spec is None:
        raise ValueError("该模板尚未完成坐标标定，无法导出 JSON")
    data = spec_to_dict(spec)
    data["name"] = sheet["name"]
    data["label"] = sheet["name"]
    return sheet["name"], data


def activate_sheet(sheet_id: str) -> dict:
    if get_sheet(sheet_id) is None:
        raise ValueError("答题卡模板不存在")
    _write_active(sheet_id)
    return get_sheet(sheet_id)


def delete_sheet(sheet_id: str) -> None:
    sheet = get_sheet(sheet_id)
    if sheet is None:
        raise ValueError("答题卡模板不存在")
    shutil.rmtree(_sheet_dir(sheet_id), ignore_errors=True)
    if _read_active_id() == sheet_id:
        _active_path().unlink(missing_ok=True)


def read_preview(sheet_id: str, page: int) -> bytes | None:
    try:
        folder = _sheet_dir(sheet_id)
    except ValueError:
        return None
    path = folder / f"page-{page}.png"
    return path.read_bytes() if path.exists() else None


def _load_meta_for_spec(sheet_id: str) -> dict:
    try:
        folder = _sheet_dir(sheet_id)
    except ValueError as exc:
        raise ValueError("答题卡模板不存在") from exc
    meta = _read_meta(folder) if folder.is_dir() else None
    if meta is None:
        raise ValueError("答题卡模板不存在")
    return meta


def resolve_template_spec(sheet_id: str) -> TemplateSpec | None:
    meta = _load_meta_for_spec(sheet_id)
    raw = meta.get("spec")
    if not raw:
        return None
    try:
        return parse_template_spec(raw, key=str(meta["id"]))
    except ValueError as exc:
        raise ValueError("答题卡模板标定数据损坏，请重新标定或重新导入 JSON") from exc


def template_question_map(sheet_id: str) -> dict[int, list[str]]:
    spec = resolve_template_spec(sheet_id)
    if spec is None:
        return {}
    mapping: dict[int, list[str]] = {}
    for page in spec.pages:
        for number, question in page.questions.items():
            mapping.setdefault(number, [bubble.option for bubble in question.bubbles])
    return mapping


def read_calibration(sheet_id: str) -> dict | None:
    try:
        meta = _load_meta_for_spec(sheet_id)
    except ValueError:
        return None
    raw = meta.get("spec")
    if not raw:
        return None
    try:
        return spec_to_dict(parse_template_spec(raw, key=str(meta["id"])))
    except ValueError:
        return None


def _percent(value: float, total: float) -> float:
    if not total:
        return 0.0
    return round(min(100.0, max(0.0, value / total * 100.0)), 2)


def layout_preview(sheet_id: str) -> dict:
    sheet = get_sheet(sheet_id)
    if sheet is None:
        raise ValueError("答题卡模板不存在")
    calibration = read_calibration(sheet_id) or {}
    pages: list[dict] = []
    for spec_page in calibration.get("pages") or []:
        try:
            page_index = int(spec_page.get("pageIndex") or 0)
        except (TypeError, ValueError):
            page_index = 0
        page_number = page_index + 1
        content = read_preview(sheet_id, page_number)
        if content is None and page_number != 1:
            content = read_preview(sheet_id, 1)
            page_number = 1
        if content is None:
            pages.append({
                "page": page_number, "available": False, "imageSize": None,
                "anchors": [], "questions": [],
            })
            continue
        with Image.open(BytesIO(content)) as image:
            width, height = image.size
        anchors = [
            [_percent(float(point[0]), width), _percent(float(point[1]), height)]
            for point in spec_page.get("anchors") or []
            if isinstance(point, (list, tuple)) and len(point) >= 2
        ]
        questions = []
        for number, item in (spec_page.get("questions") or {}).items():
            bubbles = []
            for bubble in item.get("bubbles") or []:
                bubbles.append({
                    "option": str(bubble.get("option") or ""),
                    "x": _percent(float(bubble.get("x") or 0), width),
                    "y": _percent(float(bubble.get("y") or 0), height),
                    "width": _percent(float(bubble.get("width") or 0), width),
                    "height": _percent(float(bubble.get("height") or 0), height),
                })
            questions.append({"number": int(number), "bubbles": bubbles})
        questions.sort(key=lambda item: item["number"])
        pages.append({
            "page": page_number,
            "available": True,
            "imageSize": {"width": width, "height": height},
            "anchors": anchors,
            "questions": questions,
        })
    return {
        "id": sheet["id"],
        "name": sheet["name"],
        "calibrated": bool(calibration),
        "previewUrls": sheet["previewUrls"],
        "pages": pages,
    }


def save_calibration(sheet_id: str, spec) -> dict:
    meta = _load_meta_for_spec(sheet_id)
    normalized = spec_to_dict(parse_template_spec(spec, key=sheet_id))
    normalized["name"] = meta["name"]
    normalized["label"] = meta["name"]
    meta["spec"] = normalized
    _write_meta(meta)
    return get_sheet(sheet_id)
