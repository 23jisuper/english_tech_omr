"""自动检测答题卡版式：四角定位标 + 空心选项框网格 → 结构化标定数据。

原理：印刷的选项框是尺寸一致、等距排列的空心小矩形，与文字（实心、更小）、
下划线（细长）、作文格（更大）在尺寸/长宽比/填充率上可区分。流程：
1. _find_anchors 自动定位四角定位标（与正式识别同一套检测）；
2. 多阈值二值化 + 连通域，按尺寸窗/长宽比/填充率过滤出气泡候选；
3. 按 y 聚类成行；行内按间距突变切分为题组（同题选项等距，列间隙更大）。

检测结果是"候选版式"，返回给前端由教师核对题号映射后保存，不直接生效。
"""
from __future__ import annotations

from io import BytesIO

import numpy as np
from PIL import Image, ImageOps

from ..config import require
from .geometry import _components, _find_anchors

# 气泡候选过滤参数（相对页面尺寸的比例，适配任意分辨率）。
BUBBLE_WIDTH_RANGE = (0.018, 0.05)
BUBBLE_HEIGHT_RANGE = (0.006, 0.022)
BUBBLE_ASPECT_RANGE = (1.1, 3.8)
BUBBLE_FILL_RANGE = (0.03, 0.72)
ANCHOR_EXCLUSION = 0.02   # 距定位标中心该比例页宽内的暗块视为定位标本体
ROW_TOLERANCE = 0.007     # 行聚类 y 容差（页高比例）
SPLIT_RATIO = 1.6         # 行内间距超过中位间距该倍数视为题组边界
MIN_GROUP = 2             # 一题至少的选项数；孤立气泡视为噪声丢弃
MAX_GROUP = 7


def _cluster_rows(boxes: list[tuple[float, float, float, float]], tolerance: float) -> list[list[tuple[float, float, float, float]]]:
    """按 y 中心聚类成行（同行印刷气泡 y 一致）。"""
    ordered = sorted(boxes, key=lambda box: box[1])
    rows: list[list[tuple[float, float, float, float]]] = []
    for box in ordered:
        if rows and box[1] - rows[-1][-1][1] <= tolerance:
            rows[-1].append(box)
        else:
            rows.append([box])
    return rows


def _split_questions(row: list[tuple[float, float, float, float]]) -> list[list[tuple[float, float, float, float]]]:
    """行内按间距突变切分题组：同题选项等距，跨列间隙明显更大。"""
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


def detect_sheet_layout(png: bytes) -> dict:
    """检测一页模板的定位标与气泡题组。定位标失败或无气泡时抛 ValueError。"""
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
    pixels = np.asarray(gray)

    best: tuple[int, int, list] | None = None  # (行数, 题组数, 题组)
    for threshold in require("omr", "anchors", "thresholds"):
        candidates = []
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
            center = np.array([(x1 + x2) / 2, (y1 + y2) / 2])
            if np.min(np.hypot(anchor_array[:, 0] - center[0], anchor_array[:, 1] - center[1])) < width * ANCHOR_EXCLUSION:
                continue  # 定位标本体
            candidates.append((*center, box_w, box_h))
        rows = [row for row in _cluster_rows(candidates, height * ROW_TOLERANCE) if len(row) >= MIN_GROUP]
        questions = [group for row in rows for group in _split_questions(row)]
        score = (len(rows), len(questions))
        if best is None or score > (best[0], best[1]):
            best = (len(rows), len(questions), questions)

    if best is None or not best[2]:
        raise ValueError("未能在模板中检测到选项气泡网格；请确认模板包含印刷的空心选项框，或改用手动标定")

    questions = sorted(best[2], key=lambda group: (group[0][1], group[0][0]))
    return {
        # anchor_array/bubbles 均在缩放后坐标系，除回 scale 还原为预览图原始像素坐标
        "anchors": [[round(float(x) / scale, 1), round(float(y) / scale, 1)] for x, y in anchor_array],
        "questions": [
            {
                "bubbles": [
                    {"x": round(float(x) / scale, 1), "y": round(float(y) / scale, 1),
                     "width": round(float(box_w) / scale, 1), "height": round(float(box_h) / scale, 1)}
                    for x, y, box_w, box_h in sorted(group, key=lambda box: box[0])
                ],
            }
            for group in questions
        ],
    }
