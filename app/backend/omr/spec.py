"""答题卡模板规格 TemplateSpec：OMR 引擎的唯一输入。"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping

from .models import BubbleSpec, QuestionSpec

SCHEMA_VERSION = 2
OPTION_LETTERS = "ABCDEFG"
MIN_OPTIONS = 2
MAX_OPTIONS = 7


@dataclass(frozen=True)
class PageSpec:
    page_index: int
    anchors: tuple[tuple[float, float], ...]
    questions: dict[int, QuestionSpec]


@dataclass(frozen=True)
class TemplateSpec:
    key: str
    name: str
    pages: tuple[PageSpec, ...]
    label: str = ""
    sheet_id: str = ""

    def page(self, page_index: int = 0) -> PageSpec:
        if not self.pages:
            raise ValueError("答题卡模板没有页面坐标")
        if len(self.pages) == 1:
            return self.pages[0]
        for page in self.pages:
            if page.page_index == page_index:
                return page
        raise ValueError(f"模板「{self.name}」没有第 {page_index + 1} 页的坐标")


def parse_template_spec(data: Any, *, key: str = "") -> TemplateSpec:
    if not isinstance(data, Mapping):
        raise ValueError("模板数据格式不正确")
    try:
        version = int(data.get("schemaVersion", SCHEMA_VERSION))
    except (TypeError, ValueError) as exc:
        raise ValueError("模板 schemaVersion 必须是整数") from exc
    if version not in {1, SCHEMA_VERSION}:
        raise ValueError(f"不支持的模板版本：{version}")

    name = str(data.get("name") or data.get("templateName") or key or "自定义模板")
    raw_pages = data.get("pages")
    if version == 1 or raw_pages is None:
        pages = (_parse_page(data, 0),)
    else:
        if not isinstance(raw_pages, list) or not raw_pages:
            raise ValueError("模板 pages 至少需要一页")
        pages = tuple(_parse_page(raw, index) for index, raw in enumerate(raw_pages))
    _ensure_unique_pages(pages)
    return TemplateSpec(
        key=str(data.get("key") or key),
        name=name,
        pages=tuple(sorted(pages, key=lambda page: page.page_index)),
        label=str(data.get("label") or name),
        sheet_id=str(data.get("sheetId") or ""),
    )


def spec_to_dict(spec: TemplateSpec) -> dict:
    return {
        "schemaVersion": SCHEMA_VERSION,
        "key": spec.key,
        "name": spec.name,
        "label": spec.label or spec.name,
        "pages": [
            {
                "pageIndex": page.page_index,
                "anchors": [[round(x, 2), round(y, 2)] for x, y in page.anchors],
                "questions": {
                    str(number): {
                        "bubbles": [
                            {
                                "option": bubble.option,
                                "x": round(bubble.x, 2),
                                "y": round(bubble.y, 2),
                                "width": round(bubble.width, 2),
                                "height": round(bubble.height, 2),
                            }
                            for bubble in question.bubbles
                        ]
                    }
                    for number, question in sorted(page.questions.items())
                },
            }
            for page in spec.pages
        ],
    }


def _parse_page(raw: Any, default_index: int) -> PageSpec:
    if not isinstance(raw, Mapping):
        raise ValueError("模板页面数据格式不正确")
    try:
        page_index = int(raw.get("pageIndex", default_index))
    except (TypeError, ValueError) as exc:
        raise ValueError("模板 pageIndex 必须是整数") from exc
    if page_index < 0:
        raise ValueError("模板 pageIndex 不能为负数")

    anchors = _parse_anchors(raw.get("anchors"))
    raw_questions = raw.get("questions")
    if not isinstance(raw_questions, Mapping) or not raw_questions:
        raise ValueError(f"第 {page_index + 1} 页必须包含至少一道选择题的气泡坐标")

    questions: dict[int, QuestionSpec] = {}
    for number, item in raw_questions.items():
        try:
            number = int(number)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"题号 {number!r} 不是有效整数") from exc
        if number < 1:
            raise ValueError(f"题号 {number} 无效")
        questions[number] = QuestionSpec(number, _parse_bubbles(item, number))
    return PageSpec(page_index, anchors, questions)


def orient_anchors(raw: Any) -> tuple[tuple[float, float], ...]:
    if not isinstance(raw, (list, tuple)) or len(raw) != 4:
        raise ValueError("模板必须包含 4 个定位标坐标")
    try:
        points = [(float(point[0]), float(point[1])) for point in raw]
    except (TypeError, ValueError, IndexError, KeyError) as exc:
        raise ValueError("定位标坐标必须是 [x, y] 数值对") from exc
    if len(set(points)) != 4:
        raise ValueError("四个定位标不能重合，请按答题卡四角重新标定")

    top_left = min(points, key=lambda point: point[0] + point[1])
    bottom_right = max(points, key=lambda point: point[0] + point[1])
    top_right = max(points, key=lambda point: point[0] - point[1])
    bottom_left = min(points, key=lambda point: point[0] - point[1])
    ordered = (top_left, top_right, bottom_left, bottom_right)
    if len(set(ordered)) != 4:
        raise ValueError("四个定位标分布过于集中，无法自动判断方位，请按答题卡四角重新标定")
    # 图像坐标 y 向下，左上→右上→右下→左下 的循环方向为顺时针。
    _ensure_clockwise(top_left, top_right, bottom_right, bottom_left)
    if not (
        top_left[0] < top_right[0]
        and bottom_left[0] < bottom_right[0]
        and top_left[1] < bottom_left[1]
        and top_right[1] < bottom_right[1]
    ):
        raise ValueError("四个定位标不能构成端正的四边形，请按答题卡四角重新标定")
    return ordered


def _ensure_clockwise(*corners: tuple[float, float]) -> None:
    for index, origin in enumerate(corners):
        first = corners[(index + 1) % len(corners)]
        second = corners[(index + 2) % len(corners)]
        cross = (first[0] - origin[0]) * (second[1] - origin[1]) - (
            first[1] - origin[1]
        ) * (second[0] - origin[0])
        if abs(cross) <= 1e-9:
            raise ValueError("四个定位标存在三点共线，请按答题卡四角重新标定")
        if cross < 0:
            raise ValueError("四个定位标不能构成凸四边形，请按答题卡四角重新标定")


def _parse_anchors(raw: Any) -> tuple[tuple[float, float], ...]:
    return orient_anchors(raw)


def _parse_bubbles(item: Any, number: int) -> tuple[BubbleSpec, ...]:
    raw = item.get("bubbles") if isinstance(item, Mapping) else None
    if not isinstance(raw, list) or not MIN_OPTIONS <= len(raw) <= MAX_OPTIONS:
        raise ValueError(f"第 {number} 题的选项气泡数量须在 {MIN_OPTIONS}~{MAX_OPTIONS} 个之间")
    bubbles = []
    for bubble in raw:
        if not isinstance(bubble, Mapping):
            raise ValueError(f"第 {number} 题的选项气泡格式不正确")
        option = str(bubble.get("option", ""))
        if option not in OPTION_LETTERS:
            raise ValueError(f"第 {number} 题的选项 {option!r} 无效（应为 A~G）")
        try:
            bubbles.append(
                BubbleSpec(
                    option,
                    float(bubble["x"]),
                    float(bubble["y"]),
                    float(bubble["width"]),
                    float(bubble["height"]),
                )
            )
        except (KeyError, TypeError, ValueError) as exc:
            raise ValueError(f"第 {number} 题选项 {option} 的坐标数据不完整") from exc
    options = [bubble.option for bubble in bubbles]
    if len(set(options)) != len(options):
        raise ValueError(f"第 {number} 题存在重复的选项字母")
    return tuple(bubbles)


def _ensure_unique_pages(pages: tuple[PageSpec, ...]) -> None:
    indexes = [page.page_index for page in pages]
    if len(set(indexes)) != len(indexes):
        raise ValueError("模板存在重复的 pageIndex")
