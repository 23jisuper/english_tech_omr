"""固定模板 OMR 的独立测试接口。"""
from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from .config import require
from .omr import TEMPLATE_NAME, recognize_choice_sheet
from .omr.registry import BUILTIN_TEMPLATES

router = APIRouter(prefix="/api/omr", tags=["omr"])
ALLOWED_IMAGES = set(require("app", "upload", "allowed_images"))
MAX_FILE_MB = require("app", "upload", "max_file_mb")
MAX_FILE_SIZE = MAX_FILE_MB * 1024 * 1024


def _resolve_template(template_key: str):
    module = BUILTIN_TEMPLATES.get(template_key)
    if module is None:
        raise HTTPException(400, f"未知模板：{template_key}（可选：{'、'.join(BUILTIN_TEMPLATES)}）")
    return module


def _parse_question_numbers(raw: str, available: dict) -> list[int]:
    raw = raw.strip()
    if not raw:
        return sorted(available)
    numbers: set[int] = set()
    for part in raw.replace("，", ",").split(","):
        part = part.strip()
        if not part:
            continue
        if "-" in part:
            start_text, end_text = part.split("-", 1)
            start, end = int(start_text), int(end_text)
            if start > end:
                raise ValueError(f"题号范围无效：{part}")
            numbers.update(range(start, end + 1))
        else:
            numbers.add(int(part))
    if not numbers:
        raise ValueError("请至少提供一个题号")
    unsupported = sorted(number for number in numbers if number not in available)
    if unsupported:
        raise ValueError(f"当前模板不支持题号：{unsupported}")
    return sorted(numbers)


def _parse_questions(raw: str, question_numbers: str, question_type: str, available: dict) -> list[dict[str, Any]]:
    if raw.strip():
        try:
            value = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise ValueError("questions 必须是 JSON 数组") from exc
        if not isinstance(value, list):
            raise ValueError("questions 必须是 JSON 数组")
        questions = []
        for item in value:
            if not isinstance(item, dict) or "number" not in item:
                raise ValueError("questions 每项至少需要 number 字段")
            number = int(item["number"])
            if number not in available:
                raise ValueError(f"当前模板不支持题号：{number}")
            item_type = item.get("type", "single")
            if item_type not in {"single", "multiple"}:
                raise ValueError("题型仅支持 single 或 multiple")
            questions.append({"number": number, "type": item_type})
        return questions

    if question_type not in {"single", "multiple"}:
        raise ValueError("题型仅支持 single 或 multiple")
    return [{"number": number, "type": question_type} for number in _parse_question_numbers(question_numbers, available)]


@router.get("/template")
def template_info(key: str = TEMPLATE_NAME):
    module = _resolve_template(key)
    questions = module.QUESTIONS
    return {
        "name": module.TEMPLATE_NAME,
        "questionCount": len(questions),
        "questionNumbers": sorted(questions),
        "optionCounts": {number: len(spec.bubbles) for number, spec in sorted(questions.items())},
        "available": list(BUILTIN_TEMPLATES),
    }


@router.post("/test")
async def test_recognition(
    file: UploadFile = File(...),
    questions: str = Form(""),
    question_numbers: str = Form(""),
    question_type: str = Form("single"),
    template_key: str = Form(TEMPLATE_NAME),
):
    module = _resolve_template(template_key)
    if file.content_type not in ALLOWED_IMAGES:
        raise HTTPException(415, "仅支持 JPG、PNG 或 WebP 答题卡图片")
    content = await file.read(MAX_FILE_SIZE + 1)
    if not content:
        raise HTTPException(400, "上传的是空文件")
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(413, f"答题卡图片不能超过 {MAX_FILE_MB} MB")
    try:
        parsed_questions = _parse_questions(questions, question_numbers, question_type, module.QUESTIONS)
        return recognize_choice_sheet(content, parsed_questions, include_debug=True, template_key=module.TEMPLATE_NAME)
    except (ValueError, OSError) as exc:
        raise HTTPException(400, str(exc)) from exc
