"""选择题识别：把 backend.omr 引擎结果转换为批改流程结构。"""
from __future__ import annotations

from typing import Any, Iterable, Mapping

import numpy as np

from .omr import TemplateSpec, recognize_choice_sheet

_LOCAL_FEEDBACK_PREFIX = {
    "answered": "本地 OMR 识别",
    "blank": "本地 OMR 判定未作答",
    "multiple": "本地 OMR 检测到多涂，需人工复核",
    "ambiguous": "本地 OMR 判定存疑，需人工复核",
}


def _normalize_questions(questions: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    return [{"number": int(q["number"]), "type": str(q["type"])} for q in questions]


def recognize_page(content: bytes, questions: list[dict[str, Any]], page_index: int = 0,
                   spec: TemplateSpec | None = None) -> dict[int, dict[str, Any]]:
    payload = recognize_choice_sheet(content, questions, spec=spec, page_index=page_index)
    alignment = payload.get("alignment") or {}
    results: dict[int, dict[str, Any]] = {}
    for item in payload["results"]:
        if item["status"] == "missing":
            continue
        answer = item["answer"] if item["status"] != "blank" else ""
        prefix = _LOCAL_FEEDBACK_PREFIX.get(item["status"], "本地 OMR 识别")
        reason = item.get("reason") or ""
        results[item["number"]] = {
            "number": item["number"],
            "answer": answer,
            "confidence": item["confidence"],
            "score": None,
            "feedback": f"{prefix}：{reason}" if reason else prefix,
            "detail": {
                "engine": "omr",
                "status": item["status"],
                "options": item.get("options") or [],
                "anchors": alignment.get("anchors") or [],
                "imageSize": payload.get("imageSize") or {},
                "pageIndex": page_index,
            },
        }
    return results


def recognize_standard_choices(pages: list[tuple[bytes, str]], questions: Iterable[Mapping[str, Any]],
                               spec: TemplateSpec | None = None) -> dict[int, dict[str, Any]]:
    normalized = _normalize_questions(questions)
    merged: dict[int, dict[str, Any]] = {}
    succeeded = 0
    errors: list[str] = []
    for page_index, (content, _mime_type) in enumerate(pages):
        try:
            page_results = recognize_page(content, normalized, page_index, spec=spec)
            succeeded += 1
        except (OSError, ValueError, np.linalg.LinAlgError) as exc:
            # 单页失败不阻断整份；全部页都无法对齐时再把原因抛给前端
            errors.append(str(exc) or "答题卡识别失败")
            continue
        for number, result in page_results.items():
            previous = merged.get(number)
            if previous is None or (bool(result["answer"]), result["confidence"]) > (bool(previous["answer"]), previous["confidence"]):
                merged[number] = result
    if succeeded == 0 and errors:
        raise ValueError(errors[0])
    return merged
