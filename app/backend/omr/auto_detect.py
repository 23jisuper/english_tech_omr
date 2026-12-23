"""自动检测答题卡版式：四角定位标 + 空心选项框网格 → 结构化标定数据。"""
from __future__ import annotations

from io import BytesIO

import numpy as np
from PIL import Image, ImageOps

from ..config import require
from .geometry import _components, _find_anchors
from .spec import OPTION_LETTERS

# 相对页面尺寸的比例
BUBBLE_WIDTH_RANGE = (0.018, 0.05)
BUBBLE_HEIGHT_RANGE = (0.006, 0.022)
BUBBLE_ASPECT_RANGE = (1.1, 3.8)
BUBBLE_FILL_RANGE = (0.03, 0.72)
ANCHOR_EXCLUSION = 0.02
ROW_TOLERANCE = 0.007
SPLIT_RATIO = 1.6
MIN_GROUP = 2
MAX_GROUP = 7


def _cluster_rows(boxes: list[tuple[float, float, float, float]], tolerance: float) -> list[list[tuple[float, float, float, float]]]:
    ordered = sorted(boxes, key=lambda box: box[1])
    rows: list[list[tuple[float, float, float, float]]] = []
    for box in ordered:
        if rows and box[1] - rows[-1][-1][1] <= tolerance:
            rows[-1].append(box)
        else:
            rows.append([box])
    return rows


def _split_questions(row: list[tuple[float, float, float, float]]) -> list[list[tuple[float, float, float, float]]]:
    row = sorted(row, key=lambda box: box[0])
    if len(row) < MIN_GROUP:
        return []
    gaps = [right[0] - left[0] for left, right in zip(row, row[1:])]
    median = float(np.median(gaps))
    if median <= 0:
        return []
    groups: list[list[tuple[float, float, float, float]]] = []
    current = [row[0]]
    for previous, box in zip(row, row[1:]):
        if box[0] - previous[0] > median * SPLIT_RATIO and len(current) >= MIN_GROUP:
            groups.append(current)
            current = []
        current.append(box)
    if len(current) >= MIN_GROUP:
        groups.append(current)
    return [group for group in groups if MIN_GROUP <= len(group) <= MAX_GROUP]


def _drop_isolated(groups: list[list[tuple[float, float, float, float]]]) -> list[list[tuple[float, float, float, float]]]:
    if len(groups) <= 1:
        return groups
    centers = [
        (sum(box[0] for box in boxes) / len(boxes), sum(box[1] for box in boxes) / len(boxes))
        for boxes in groups
    ]
    widths = [box[2] for boxes in groups for box in boxes]
    heights = [box[3] for boxes in groups for box in boxes]
    x_tolerance = float(np.median(widths)) * 1.5 if widths else 0.0
    y_tolerance = float(np.median(heights)) * 1.5 if heights else 0.0
    kept = []
    for index, boxes in enumerate(groups):
        center_x, center_y = centers[index]
        aligned = any(
            other_index != index
            and (
                abs(center_x - other_x) <= x_tolerance
                or abs(center_y - other_y) <= y_tolerance
            )
            for other_index, (other_x, other_y) in enumerate(centers)
        )
        if aligned:
            kept.append(boxes)
    return kept


def _close_horizontal(mask: np.ndarray, radius: int) -> np.ndarray:
    dilated = mask.copy()
    for shift in range(1, radius + 1):
        dilated[:, shift:] |= mask[:, :-shift]
        dilated[:, :-shift] |= mask[:, shift:]
    eroded = dilated.copy()
    for shift in range(1, radius + 1):
        eroded[:, shift:] &= dilated[:, :-shift]
        eroded[:, :-shift] &= dilated[:, shift:]
    return eroded


def _keep_main_cluster(groups: list[list[tuple[float, float, float, float]]]) -> list[list[tuple[float, float, float, float]]]:
    if len(groups) < 3:
        return groups
    centers = sorted((sum(box[1] for box in boxes) / len(boxes), boxes) for boxes in groups)
    values = [item[0] for item in centers]
    gaps = [right - left for left, right in zip(values, values[1:]) if right - left > 1]
    if not gaps:
        return groups
    threshold = float(np.median(gaps)) * 3
    clusters: list[list[tuple[float, list]]] = []
    current = [centers[0]]
    for previous, item in zip(centers, centers[1:]):
        if item[0] - previous[0] > threshold:
            clusters.append(current)
            current = [item]
        else:
            current.append(item)
    clusters.append(current)
    return [item[1] for item in max(clusters, key=len)]


def _bracket_questions(
    pixels: np.ndarray,
    width: int,
    height: int,
    thresholds: list[int],
    anchor_array: np.ndarray,
) -> list[list[tuple[float, float, float, float]]]:
    candidates: list[tuple[float, float, float, float]] = []
    for threshold in thresholds:
        mask = _close_horizontal(pixels < threshold, 3)
        for x1, y1, x2, y2, area in _components(mask):
            box_w, box_h = x2 - x1 + 1, y2 - y1 + 1
            if not (width * 0.0135 <= box_w <= width * 0.028):
                continue
            if not (height * 0.005 <= box_h <= height * 0.014):
                continue
            aspect = box_w / box_h
            if not 1.1 <= aspect <= 2.2:
                continue
            fill = area / (box_w * box_h)
            if not 0.2 <= fill <= 0.95:
                continue
            center_x, center_y = (x1 + x2) / 2, (y1 + y2) / 2
            if np.min(np.hypot(anchor_array[:, 0] - center_x, anchor_array[:, 1] - center_y)) < width * ANCHOR_EXCLUSION:
                continue
            if any(
                abs(center_x - cx) < 4 and abs(center_y - cy) < 4
                for cx, cy, _, _ in candidates
            ):
                continue
            candidates.append((center_x, center_y, box_w, box_h))

    rows = [row for row in _cluster_rows(candidates, height * ROW_TOLERANCE) if len(row) >= MIN_GROUP]
    questions = [group for row in rows for group in _split_questions(row)]
    return _keep_main_cluster(_drop_isolated(questions))


def _reading_order(groups: list[list[tuple[float, float, float, float]]]) -> list[list[tuple[float, float, float, float]]]:
    if not groups:
        return []
    items = []
    for group in groups:
        xs = [box[0] for box in group]
        ys = [box[1] for box in group]
        items.append((sum(xs) / len(xs), sum(ys) / len(ys), group))

    items.sort(key=lambda item: item[1])
    gaps = [right[1] - left[1] for left, right in zip(items, items[1:]) if right[1] - left[1] > 1]
    band_gap = float(np.median(gaps)) * 1.5 if gaps else 0.0
    bands: list[list[tuple[float, float, list]]] = []
    current = [items[0]]
    for previous, item in zip(items, items[1:]):
        if item[1] - previous[1] > band_gap:
            bands.append(current)
            current = [item]
        else:
            current.append(item)
    bands.append(current)

    widths = [box[2] for group in groups for box in group]
    column_gap = float(np.median(widths)) * 1.5 if widths else 0.0
    ordered: list[list[tuple[float, float, float, float]]] = []
    for band in bands:
        band.sort(key=lambda item: item[0])
        columns = []
        column = [band[0]]
        for previous, item in zip(band, band[1:]):
            if item[0] - previous[0] > column_gap:
                columns.append(column)
                column = [item]
            else:
                column.append(item)
        columns.append(column)
        for column in columns:
            ordered.extend(item[2] for item in sorted(column, key=lambda item: item[1]))
    return ordered


def _layout_warnings(questions: list[list[tuple[float, float, float, float]]]) -> list[str]:
    widths = [box[2] for group in questions for box in group]
    heights = [box[3] for group in questions for box in group]
    if not widths:
        return []
    median_width = float(np.median(widths))
    median_height = float(np.median(heights))
    warnings: list[str] = []
    for index, group in enumerate(questions, start=1):
        if any(
            abs(box[2] - median_width) > median_width * 0.5 or abs(box[3] - median_height) > median_height * 0.5
            for box in group
        ):
            warnings.append(f"第 {index} 组气泡尺寸与同页中位数差异较大，请核对")
            continue
        ordered = sorted(group, key=lambda box: box[0])
        if any(right[0] - left[0] < (left[2] + right[2]) / 2 for left, right in zip(ordered, ordered[1:])):
            warnings.append(f"第 {index} 组气泡存在重叠，请核对")
    return warnings


def detect_sheet_layout(png: bytes, order: str = "column", anchors_only: bool = False) -> dict:
    image = ImageOps.exif_transpose(Image.open(BytesIO(png)))
    gray = ImageOps.grayscale(image)
    width, height = gray.size
    anchors = _find_anchors(gray)
    anchor_array = np.asarray(anchors)

    scale = min(1.0, require("omr", "anchors", "detect_max_width") / width)
    if scale < 1:
        gray = gray.resize((round(width * scale), round(height * scale)))
        width, height = gray.size
        anchor_array = anchor_array * scale

    anchor_json = [[round(float(x) / scale, 1), round(float(y) / scale, 1)] for x, y in anchor_array]
    if anchors_only:
        return {"anchors": anchor_json, "warnings": [], "questions": []}

    pixels = np.asarray(gray)

    # 多阈值取并集，按中心距离去重
    thresholds = require("omr", "anchors", "thresholds")
    candidates: list[tuple[float, float, float, float]] = []
    for threshold in thresholds:
        for x1, y1, x2, y2, area in _components(pixels < threshold):
            box_w, box_h = x2 - x1 + 1, y2 - y1 + 1
            if not (width * BUBBLE_WIDTH_RANGE[0] <= box_w <= width * BUBBLE_WIDTH_RANGE[1]):
                continue
            if not (height * BUBBLE_HEIGHT_RANGE[0] <= box_h <= height * BUBBLE_HEIGHT_RANGE[1]):
                continue
            aspect = box_w / box_h
            if not BUBBLE_ASPECT_RANGE[0] <= aspect <= BUBBLE_ASPECT_RANGE[1]:
                continue
            fill = area / (box_w * box_h)
            if not BUBBLE_FILL_RANGE[0] <= fill <= BUBBLE_FILL_RANGE[1]:
                continue
            center_x, center_y = (x1 + x2) / 2, (y1 + y2) / 2
            if np.min(np.hypot(anchor_array[:, 0] - center_x, anchor_array[:, 1] - center_y)) < width * ANCHOR_EXCLUSION:
                continue
            duplicate = any(
                abs(center_x - cx) < max(box_w, candidate_w) * 0.5
                and abs(center_y - cy) < max(box_h, candidate_h) * 0.5
                for cx, cy, candidate_w, candidate_h in candidates
            )
            if not duplicate:
                candidates.append((center_x, center_y, box_w, box_h))

    rows = [row for row in _cluster_rows(candidates, height * ROW_TOLERANCE) if len(row) >= MIN_GROUP]
    questions = [group for row in rows for group in _split_questions(row)]
    questions = _drop_isolated(questions)

    if len(questions) < 10:
        bracket_questions = _bracket_questions(pixels, width, height, thresholds, anchor_array)
        if len(bracket_questions) > len(questions):
            questions = bracket_questions

    if not questions:
        raise ValueError("未能在模板中检测到选项气泡网格；请确认模板包含印刷的空心选项框，或改用手动标定")

    if order == "row":
        questions = sorted(questions, key=lambda group: (group[0][1], group[0][0]))
    else:
        questions = _reading_order(questions)
    return {
        "anchors": anchor_json,
        "warnings": _layout_warnings(questions),
        "questions": [
            {
                "bubbles": [
                    {
                        "option": OPTION_LETTERS[position],
                        "x": round(float(x) / scale, 1),
                        "y": round(float(y) / scale, 1),
                        "width": round(float(box_w) / scale, 1),
                        "height": round(float(box_h) / scale, 1),
                    }
                    for position, (x, y, box_w, box_h) in enumerate(sorted(group, key=lambda box: box[0]))
                ],
            }
            for group in questions
        ],
    }
