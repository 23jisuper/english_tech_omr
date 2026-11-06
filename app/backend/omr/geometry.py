"""四角定位、单应性变换与模板坐标映射。"""
from __future__ import annotations

from collections import deque

import numpy as np
from PIL import Image

from ..config import require
from .models import AlignmentResult
from .template import CANONICAL_ANCHORS, TEMPLATE_HEIGHT, TEMPLATE_WIDTH

# 所有阈值来自项目根目录 config.yaml 的 omr.anchors / omr.alignment / omr.roi 段。
DETECT_MAX_WIDTH = require("omr", "anchors", "detect_max_width")
ANCHOR_THRESHOLDS = tuple(require("omr", "anchors", "thresholds"))
EXPECTED_SIZE_RATIO = require("omr", "anchors", "expected_size_ratio")
SIZE_TOLERANCE = require("omr", "anchors", "size_tolerance")
MIN_BOX = require("omr", "anchors", "min_box")
MAX_WIDTH_RATIO = require("omr", "anchors", "max_width_ratio")
MAX_HEIGHT_RATIO = require("omr", "anchors", "max_height_ratio")
ASPECT_MIN = require("omr", "anchors", "aspect_min")
ASPECT_MAX = require("omr", "anchors", "aspect_max")
ASPECT_TOLERANCE = require("omr", "anchors", "aspect_tolerance")
FILL_MIN = require("omr", "anchors", "fill_min")
FILL_MAX = require("omr", "anchors", "fill_max")
FILL_IDEAL_MIN = require("omr", "anchors", "fill_ideal_min")
FILL_IDEAL_MAX = require("omr", "anchors", "fill_ideal_max")
CORNER_X_RATIO = require("omr", "anchors", "corner_x_ratio")
CORNER_Y_RATIO = require("omr", "anchors", "corner_y_ratio")
CORNER_DIST_X = require("omr", "anchors", "corner_dist_x")
CORNER_DIST_Y = require("omr", "anchors", "corner_dist_y")
EARLY_STOP_SCORE = require("omr", "anchors", "early_stop_score")
WEIGHT_SIZE = require("omr", "anchors", "weights", "size")
WEIGHT_ASPECT = require("omr", "anchors", "weights", "aspect")
WEIGHT_FILL = require("omr", "anchors", "weights", "fill")
WEIGHT_CORNER = require("omr", "anchors", "weights", "corner")
ALIGN_CONFIDENCE_FLOOR = require("omr", "alignment", "confidence_floor")
ALIGN_SKEW_PENALTY = require("omr", "alignment", "skew_penalty")
INNER_RATIO = require("omr", "roi", "inner_ratio")


def _components(mask: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    """返回暗色连通域：x1, y1, x2, y2, area。"""
    height, width = mask.shape
    visited = np.zeros(mask.shape, dtype=bool)
    output: list[tuple[int, int, int, int, int]] = []
    for y, x in np.argwhere(mask):
        if visited[y, x]:
            continue
        queue = deque([(int(y), int(x))])
        visited[y, x] = True
        min_x = max_x = int(x)
        min_y = max_y = int(y)
        count = 0
        while queue:
            cy, cx = queue.popleft()
            count += 1
            min_x, max_x = min(min_x, cx), max(max_x, cx)
            min_y, max_y = min(min_y, cy), max(max_y, cy)
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < height and 0 <= nx < width and mask[ny, nx] and not visited[ny, nx]:
                    visited[ny, nx] = True
                    queue.append((ny, nx))
        output.append((min_x, min_y, max_x, max_y, count))
    return output


def _find_anchors(gray: Image.Image) -> tuple[tuple[float, float], ...]:
    scale = min(1.0, DETECT_MAX_WIDTH / gray.width)
    detection = gray.resize((round(gray.width * scale), round(gray.height * scale))) if scale < 1 else gray
    height, width = detection.height, detection.width
    pixels = np.asarray(detection)
    expected_size = min(width, height) * EXPECTED_SIZE_RATIO
    best_by_quadrant: dict[tuple[int, int], tuple[float, float, float]] = {}

    # 手机拍摄的定位块可能是空心、浅黑或被灰色背景粘连。固定单一阈值容易失效，
    # 因此尝试多个阈值，并按尺寸、长宽比、填充比例和角落距离综合评分。
    for threshold in ANCHOR_THRESHOLDS:
        for x1, y1, x2, y2, area in _components(pixels < threshold):
            box_w, box_h = x2 - x1 + 1, y2 - y1 + 1
            if not (MIN_BOX <= box_w <= width * MAX_WIDTH_RATIO and MIN_BOX <= box_h <= height * MAX_HEIGHT_RATIO):
                continue
            aspect = box_w / box_h
            if not ASPECT_MIN <= aspect <= ASPECT_MAX:
                continue
            fill = area / (box_w * box_h)
            if not FILL_MIN <= fill <= FILL_MAX:
                continue
            x, y = (x1 + x2) / 2, (y1 + y2) / 2
            if not ((x < width * CORNER_X_RATIO or x > width * (1 - CORNER_X_RATIO)) and (y < height * CORNER_Y_RATIO or y > height * (1 - CORNER_Y_RATIO))):
                continue

            quadrant = (int(x > width / 2), int(y > height / 2))
            corner_x = width if quadrant[0] else 0
            corner_y = height if quadrant[1] else 0
            size = (box_w * box_h) ** 0.5
            size_score = max(0.0, 1.0 - abs(size - expected_size) / (expected_size * SIZE_TOLERANCE))
            aspect_score = max(0.0, 1.0 - abs(aspect - 1.0) / ASPECT_TOLERANCE)
            fill_score = 1.0 if FILL_IDEAL_MIN <= fill <= FILL_IDEAL_MAX else 0.65
            corner_distance = ((x - corner_x) / (width * CORNER_DIST_X)) ** 2 + ((y - corner_y) / (height * CORNER_DIST_Y)) ** 2
            corner_score = max(0.0, 1.0 - corner_distance ** 0.5)
            score = size_score * WEIGHT_SIZE + aspect_score * WEIGHT_ASPECT + fill_score * WEIGHT_FILL + corner_score * WEIGHT_CORNER
            previous = best_by_quadrant.get(quadrant)
            if previous is None or score > previous[0]:
                best_by_quadrant[quadrant] = (score, x, y)

        if len(best_by_quadrant) == 4 and min(item[0] for item in best_by_quadrant.values()) >= EARLY_STOP_SCORE:
            break

    anchors: list[tuple[float, float]] = []
    for quadrant in ((0, 0), (1, 0), (0, 1), (1, 1)):
        match = best_by_quadrant.get(quadrant)
        if match is None:
            raise ValueError("未找到答题卡四角定位块，请确保四个定位块完整入镜")
        _score, x, y = match
        anchors.append((x / scale, y / scale))
    return tuple(anchors)


def _homography(source: tuple[tuple[float, float], ...], target: tuple[tuple[float, float], ...]) -> np.ndarray:
    matrix, values = [], []
    for (x, y), (u, v) in zip(source, target):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        values.append(u)
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        values.append(v)
    return np.append(
        np.linalg.solve(np.asarray(matrix, dtype=float), np.asarray(values, dtype=float)), 1
    ).reshape(3, 3)


class TemplateGeometry:
    """把模板标定坐标映射到当前图片坐标。

    canonical_anchors 是模板坐标系下四角定位标的标准位置（左上、右上、左下、右下）；
    内置模板缺省使用 template.CANONICAL_ANCHORS，自定义模板传入各自标定的锚点。
    """

    def __init__(self, image: Image.Image, canonical_anchors: tuple[tuple[float, float], ...] | None = None):
        canonical = canonical_anchors or CANONICAL_ANCHORS
        self.image_width, self.image_height = image.size
        anchors = _find_anchors(image)
        self.matrix = _homography(canonical, anchors)
        top_width = anchors[1][0] - anchors[0][0]
        bottom_width = anchors[3][0] - anchors[2][0]
        left_height = anchors[2][1] - anchors[0][1]
        right_height = anchors[3][1] - anchors[1][1]
        scale_x = ((top_width + bottom_width) / 2) / (canonical[1][0] - canonical[0][0])
        scale_y = ((left_height + right_height) / 2) / (canonical[2][1] - canonical[0][1])
        scale_skew = abs(scale_x / scale_y - 1) if scale_y else 1
        confidence = max(ALIGN_CONFIDENCE_FLOOR, min(0.99, 0.99 - scale_skew * ALIGN_SKEW_PENALTY))
        self.alignment = AlignmentResult(anchors, scale_x, scale_y, confidence)

    def point(self, x: float, y: float) -> tuple[float, float]:
        transformed = self.matrix @ np.array([x, y, 1.0])
        px, py = transformed[:2] / transformed[2]
        return float(px), float(py)

    def box(self, x: float, y: float, width: float, height: float) -> tuple[int, int, int, int]:
        """映射外框并返回裁剪到图片内的轴对齐矩形。"""
        half_w, half_h = width / 2, height / 2
        points = [
            self.point(x - half_w, y - half_h),
            self.point(x + half_w, y - half_h),
            self.point(x + half_w, y + half_h),
            self.point(x - half_w, y + half_h),
        ]
        left = max(0, int(np.floor(min(point[0] for point in points))))
        top = max(0, int(np.floor(min(point[1] for point in points))))
        right = min(self.image_width, int(np.ceil(max(point[0] for point in points))))
        bottom = min(self.image_height, int(np.ceil(max(point[1] for point in points))))
        if right <= left or bottom <= top:
            raise ValueError("选项区域映射后超出图片范围")
        return left, top, right, bottom

    @staticmethod
    def inner_box(bbox: tuple[int, int, int, int], ratio: float | None = None) -> tuple[int, int, int, int]:
        """收缩选项框，避开边框、字母和周围批改痕迹。"""
        left, top, right, bottom = bbox
        width, height = right - left, bottom - top
        ratio = INNER_RATIO if ratio is None else ratio
        margin_x = width * (1 - ratio) / 2
        margin_y = height * (1 - ratio) / 2
        return (
            int(round(left + margin_x)),
            int(round(top + margin_y)),
            int(round(right - margin_x)),
            int(round(bottom - margin_y)),
        )


def normalized_page_size(alignment: AlignmentResult) -> tuple[float, float]:
    """返回定位块推算出的页面近似尺寸。"""
    return TEMPLATE_WIDTH * alignment.scale_x, TEMPLATE_HEIGHT * alignment.scale_y
