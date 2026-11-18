"""固定模板传统 OMR 识别引擎。"""
from __future__ import annotations

import base64
from io import BytesIO
from typing import Iterable, Mapping, Any

import numpy as np
from PIL import Image, ImageDraw, ImageOps

from ..config import require
from .classifier import classify_question
from .features import build_local_mean, extract_bubble_feature
from .geometry import TemplateGeometry
from .models import BubbleSpec, QuestionResult, QuestionSpec
from .registry import BUILTIN_TEMPLATES
from .template import QUESTIONS, TEMPLATE_NAME

# 来自项目根目录 config.yaml。
MIN_IMAGE_WIDTH = require("omr", "image", "min_width")
MIN_IMAGE_HEIGHT = require("omr", "image", "min_height")
REVIEW_CONFIDENCE = require("app", "review_confidence")


def _load_grayscale(content: bytes) -> tuple[Image.Image, np.ndarray]:
    image = ImageOps.exif_transpose(Image.open(BytesIO(content))).convert("L")
    if image.width > image.height:
        raise ValueError("请上传竖版答题卡图片")
    if image.width < MIN_IMAGE_WIDTH or image.height < MIN_IMAGE_HEIGHT:
        raise ValueError("图片分辨率过低，无法稳定识别选项填涂")
    return image, np.asarray(image)


def parse_bubble_spec(spec: Mapping[str, Any]) -> tuple[tuple[tuple[float, float], ...], dict[int, QuestionSpec], str]:
    """解析自定义模板的标定数据：返回 (四角锚点, 题目气泡规格, 模板名)。"""
    try:
        anchors = tuple((float(x), float(y)) for x, y in spec["anchors"])
        raw_questions = spec["questions"]
        name = str(spec.get("templateName") or "custom-calibrated")
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("模板标定数据格式不正确，请重新标定") from exc
    if len(anchors) != 4:
        raise ValueError("模板标定数据缺少四角定位标，请重新标定")
    questions: dict[int, QuestionSpec] = {}
    try:
        for number, item in raw_questions.items():
            bubbles = tuple(
                BubbleSpec(str(bubble["option"]), float(bubble["x"]), float(bubble["y"]),
                           float(bubble["width"]), float(bubble["height"]))
                for bubble in item["bubbles"]
            )
            if not bubbles:
                continue
            questions[int(number)] = QuestionSpec(int(number), bubbles)
    except (KeyError, TypeError, ValueError) as exc:
        raise ValueError("模板标定数据中的题目气泡格式不正确，请重新标定") from exc
    return anchors, questions, name


def recognize_choice_sheet(
    content: bytes,
    questions: Iterable[Mapping[str, Any]],
    include_debug: bool = False,
    spec: Mapping[str, Any] | None = None,
    template_key: str | None = None,
) -> dict:
    """识别一页固定模板答题卡。

    questions 只需要 number 和 type；没有传入时识别模板中的全部题目。
    spec 为自定义模板的标定数据（见 sheets.save_calibration）；
    spec 为 None 时按 template_key 选择内置模板，缺省使用 english-standard-v1。
    """
    image, gray = _load_grayscale(content)
    if spec is None:
        module = BUILTIN_TEMPLATES.get(template_key or "", None) or BUILTIN_TEMPLATES[TEMPLATE_NAME]
        available, canonical_anchors, template_name = module.QUESTIONS, module.CANONICAL_ANCHORS, module.TEMPLATE_NAME
    else:
        canonical_anchors, available, template_name = parse_bubble_spec(spec)
    geometry = TemplateGeometry(image, canonical_anchors=canonical_anchors)
    local_mean = build_local_mean(gray)
    requested = list(questions) or [{"number": number, "type": "single"} for number in sorted(available)]

    results: list[QuestionResult] = []
    for question in requested:
        number = int(question["number"])
        question_type = str(question.get("type") or "single")
        spec_item = available.get(number)
        if spec_item is None:
            results.append(QuestionResult(number, "", "missing", 0.0, 0.0, [], "当前模板不包含该题号"))
            continue
        features = []
        for bubble in spec_item.bubbles:
            outer_box = geometry.box(bubble.x, bubble.y, bubble.width, bubble.height)
            inner_box = geometry.inner_box(outer_box)
            features.append(extract_bubble_feature(gray, local_mean, outer_box, inner_box, bubble.option))
        results.append(classify_question(number, question_type, features))

    summary = _summary(results)
    payload = {
        "template": template_name,
        "imageSize": {"width": image.width, "height": image.height},
        "alignment": geometry.alignment.to_dict(),
        "summary": summary,
        "results": [result.to_dict() for result in results],
    }
    if include_debug:
        payload["debugImage"] = _debug_image(image, results, geometry)
    return payload


def _summary(results: list[QuestionResult]) -> dict:
    counts = {status: 0 for status in ("answered", "blank", "multiple", "ambiguous", "missing")}
    for result in results:
        counts[result.status] += 1
    review_required = sum(
        1 for result in results
        if result.status in {"multiple", "ambiguous", "missing"} or result.confidence < REVIEW_CONFIDENCE
    )
    return {
        "total": len(results),
        **counts,
        "reviewRequired": review_required,
        "autoAccepted": len(results) - review_required,
        "averageConfidence": round(sum(result.confidence for result in results) / len(results), 4) if results else 0,
    }


def _debug_image(image: Image.Image, results: list[QuestionResult], geometry: TemplateGeometry) -> str:
    canvas = image.convert("RGB")
    draw = ImageDraw.Draw(canvas, "RGBA")
    for anchor_x, anchor_y in geometry.alignment.anchors:
        draw.ellipse((anchor_x - 8, anchor_y - 8, anchor_x + 8, anchor_y + 8), outline=(37, 99, 235, 255), width=3)

    status_colors = {
        "answered": (22, 163, 74, 255),
        "blank": (37, 99, 235, 255),
        "multiple": (220, 38, 38, 255),
        "ambiguous": (217, 119, 6, 255),
        "missing": (147, 51, 234, 255),
    }
    for result in results:
        color = status_colors[result.status]
        for index, option in enumerate(result.options):
            left, top, right, bottom = option.bbox
            is_selected = option.option in result.answer
            option_color = color if is_selected or result.status != "answered" else (100, 116, 139, 180)
            draw.rectangle((left, top, right, bottom), outline=option_color, width=2 if is_selected else 1)
            if result.status == "ambiguous" and option.status == "ambiguous":
                draw.rectangle((left + 2, top + 2, right - 2, bottom - 2), outline=(217, 119, 6, 220), width=1)
            if index == 0:
                draw.text((left, max(0, top - 14)), str(result.number), fill=color)
    output = BytesIO()
    canvas.save(output, format="JPEG", quality=88, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(output.getvalue()).decode("ascii")
