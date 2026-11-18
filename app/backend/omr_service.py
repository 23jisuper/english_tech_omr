"""正式批改流程的选择题识别：委托给 backend.omr 独立 OMR 模块。

整张答题卡分两部分处理：
- 选择题（single/multiple）：本地 OMR，四角定位 + 透视映射 + 局部自适应阈值；
- 填空和作文：多模态 AI（见 ai_service）。

本模块负责把数据库题目规格转换成引擎入参、把引擎结果转换成批改流程的
结果结构，并在多页上传时按 (有答案, 置信度) 合并各页结果。
选择题不会作为 AI 的输入：空白/多涂/存疑题以低置信度或空答案落库，
由教师在复核页对照原图人工确认。
"""
from __future__ import annotations

from typing import Any, Iterable, Mapping

import numpy as np

from .omr import recognize_choice_sheet

_LOCAL_FEEDBACK_PREFIX = {
    "answered": "本地 OMR 识别",
    "blank": "本地 OMR 判定未作答",
    "multiple": "本地 OMR 检测到多涂，需人工复核",
    "ambiguous": "本地 OMR 判定存疑，需人工复核",
}


def _normalize_questions(questions: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    return [{"number": int(q["number"]), "type": str(q["type"])} for q in questions]


def recognize_page(content: bytes, questions: list[dict[str, Any]], page_index: int = 0,
                   spec: Mapping[str, Any] | None = None,
                   template_key: str | None = None) -> dict[int, dict[str, Any]]:
    """识别单页，返回 {题号: 批改流程结果结构}。模板不支持的题号跳过。"""
    payload = recognize_choice_sheet(content, questions, spec=spec, template_key=template_key)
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
                               spec: Mapping[str, Any] | None = None,
                               template_key: str | None = None) -> dict[int, dict[str, Any]]:
    """逐页识别并按 (有答案, 置信度) 合并；定位失败的页面跳过交后续 AI 兜底。

    spec 为自定义模板的标定数据；spec 与 template_key 均为 None 时使用内置 v1 模板坐标。
    """
    normalized = _normalize_questions(questions)
    merged: dict[int, dict[str, Any]] = {}
    for page_index, (content, _mime_type) in enumerate(pages):
        try:
            page_results = recognize_page(content, normalized, page_index, spec=spec, template_key=template_key)
        except (OSError, ValueError, np.linalg.LinAlgError):
            continue
        for number, result in page_results.items():
            previous = merged.get(number)
            if previous is None or (bool(result["answer"]), result["confidence"]) > (bool(previous["answer"]), previous["confidence"]):
                merged[number] = result
    return merged
