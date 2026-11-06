"""选项 ROI 特征提取。"""
from __future__ import annotations

import numpy as np

from ..config import require
from .models import BubbleFeature

# 所有阈值来自项目根目录 config.yaml 的 omr.features / omr.roi 段。
ADAPTIVE_OFFSET = require("omr", "features", "adaptive_offset")
DARK_THRESHOLD = require("omr", "features", "dark_threshold")
CONTRAST_MIN = require("omr", "features", "contrast_min")
CONTRAST_RANGE = require("omr", "features", "contrast_range")
BACKGROUND_EXPAND_X = require("omr", "features", "background_expand_x")
BACKGROUND_EXPAND_Y = require("omr", "features", "background_expand_y")
BACKGROUND_PERCENTILE = require("omr", "features", "background_percentile")
WEIGHT_FILL = require("omr", "features", "weights", "fill_ratio")
WEIGHT_DARK = require("omr", "features", "weights", "dark_ratio")
WEIGHT_CONTRAST = require("omr", "features", "weights", "contrast")
MARKED_SCORE = require("omr", "features", "marked_score")
UNMARKED_SCORE = require("omr", "features", "unmarked_score")
RADIUS_MIN = require("omr", "roi", "local_mean_radius_min")
RADIUS_MAX = require("omr", "roi", "local_mean_radius_max")
RADIUS_RATIO = require("omr", "roi", "local_mean_radius_ratio")


def _integral(gray: np.ndarray) -> np.ndarray:
    return np.pad(gray.astype(np.float64).cumsum(axis=0).cumsum(axis=1), ((1, 0), (1, 0)))


def _rect_sum(integral: np.ndarray, left: int, top: int, right: int, bottom: int) -> float:
    return float(
        integral[bottom, right]
        - integral[top, right]
        - integral[bottom, left]
        + integral[top, left]
    )


def _local_mean(gray: np.ndarray, radius: int) -> np.ndarray:
    """用积分图计算每个像素的局部背景均值。"""
    integral = _integral(gray)
    height, width = gray.shape
    y = np.arange(height)
    x = np.arange(width)
    top = np.maximum(0, y - radius)
    bottom = np.minimum(height, y + radius + 1)
    left = np.maximum(0, x - radius)
    right = np.minimum(width, x + radius + 1)
    sums = (
        integral[bottom[:, None], right[None, :]]
        - integral[top[:, None], right[None, :]]
        - integral[bottom[:, None], left[None, :]]
        + integral[top[:, None], left[None, :]]
    )
    areas = (bottom - top)[:, None] * (right - left)[None, :]
    return sums / areas


def _background_mean(gray: np.ndarray, inner: tuple[int, int, int, int]) -> float:
    """取 ROI 外圈纸张背景均值，用于计算选项与周围纸张的亮度差。"""
    left, top, right, bottom = inner
    width, height = right - left, bottom - top
    outer_left = max(0, int(round(left - width * BACKGROUND_EXPAND_X)))
    outer_top = max(0, int(round(top - height * BACKGROUND_EXPAND_Y)))
    outer_right = min(gray.shape[1], int(round(right + width * BACKGROUND_EXPAND_X)))
    outer_bottom = min(gray.shape[0], int(round(bottom + height * BACKGROUND_EXPAND_Y)))
    if outer_right <= outer_left or outer_bottom <= outer_top:
        return float(np.mean(gray))
    outer = gray[outer_top:outer_bottom, outer_left:outer_right]
    mask = np.ones(outer.shape, dtype=bool)
    mask[top - outer_top:bottom - outer_top, left - outer_left:right - outer_left] = False
    values = outer[mask]
    if not values.size:
        return float(np.mean(outer))
    # 排除外圈里的深色文字和线条，保留纸张背景的高分位数。
    return float(np.percentile(values, BACKGROUND_PERCENTILE))


def extract_bubble_feature(
    gray: np.ndarray,
    local_mean: np.ndarray,
    outer_box: tuple[int, int, int, int],
    inner_box: tuple[int, int, int, int],
    option: str,
) -> BubbleFeature:
    left, top, right, bottom = inner_box
    roi = gray[top:bottom, left:right]
    if not roi.size:
        raise ValueError(f"选项 {option} 的识别区域为空")

    # 局部自适应暗像素：阴影区域的阈值随局部背景一起下移。
    adaptive_mask = roi < (local_mean[top:bottom, left:right] - ADAPTIVE_OFFSET)
    fill_ratio = float(np.mean(adaptive_mask))
    dark_ratio = float(np.mean(roi < DARK_THRESHOLD))
    contrast = _background_mean(gray, inner_box) - float(np.mean(roi))
    contrast_score = float(np.clip((contrast - CONTRAST_MIN) / CONTRAST_RANGE, 0, 1))
    score = float(np.clip(WEIGHT_FILL * fill_ratio + WEIGHT_DARK * dark_ratio + WEIGHT_CONTRAST * contrast_score, 0, 1))

    if score >= MARKED_SCORE:
        status = "marked"
    elif score <= UNMARKED_SCORE:
        status = "unmarked"
    else:
        status = "ambiguous"
    return BubbleFeature(option, outer_box, fill_ratio, dark_ratio, contrast, score, status)


def build_local_mean(gray: np.ndarray) -> np.ndarray:
    radius = max(RADIUS_MIN, min(RADIUS_MAX, round(min(gray.shape) * RADIUS_RATIO)))
    return _local_mean(gray, radius)
