"""出厂答题卡模板：打包在 omr/templates/*.json 中的初始模板。"""
from __future__ import annotations

import json
from pathlib import Path

from .spec import TemplateSpec, parse_template_spec

SEED_TEMPLATE_DIR = Path(__file__).with_name("templates")


def _load(path: Path) -> TemplateSpec:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"出厂答题卡模板 {path.name} 读取失败：{exc}") from exc
    key = str(data.get("key") or path.stem)
    try:
        return parse_template_spec(data, key=key)
    except ValueError as exc:
        raise RuntimeError(f"出厂答题卡模板 {path.name} 数据无效：{exc}") from exc


def _load_all() -> dict[str, TemplateSpec]:
    templates: dict[str, TemplateSpec] = {}
    for path in sorted(SEED_TEMPLATE_DIR.glob("*.json")):
        spec = _load(path)
        if spec.key in templates:
            raise RuntimeError(f"出厂答题卡模板 key 重复：{spec.key}")
        templates[spec.key] = spec
    return templates


def preview_pages(key: str) -> list[Path]:
    return sorted(SEED_TEMPLATE_DIR.glob(f"{key}.page-*.png"), key=lambda path: int(path.stem.rsplit("-", 1)[-1]))


SEED_TEMPLATES = _load_all()
