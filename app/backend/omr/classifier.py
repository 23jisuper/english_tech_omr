"""基于相对阈值的选择题填涂判定。"""
from __future__ import annotations

from ..config import require
from .models import BubbleFeature, QuestionResult

# 所有阈值来自项目根目录 config.yaml 的 omr.classify 段，代码中不再硬编码。
MARKED_THRESHOLD = require("omr", "classify", "marked_threshold")
POSSIBLE_THRESHOLD = require("omr", "classify", "possible_threshold")
MIN_MARGIN = require("omr", "classify", "min_margin")
RELATIVE_RATIO = require("omr", "classify", "relative_ratio")
MULTIPLE_CONFIDENCE = require("omr", "classify", "multiple_confidence")
AMBIGUOUS_CLOSE_CONFIDENCE = require("omr", "classify", "ambiguous_close_confidence")
AMBIGUOUS_FALLBACK_CONFIDENCE = require("omr", "classify", "ambiguous_fallback_confidence")
AMBIGUOUS_MULTIPLE_CONFIDENCE = require("omr", "classify", "ambiguous_multiple_confidence")
AMBIGUOUS_CAP = require("omr", "classify", "ambiguous_cap")
WEAK_SCORE = require("omr", "classify", "weak_score")
WEAK_MARGIN = require("omr", "classify", "weak_margin")
ANSWERED_BASE = require("omr", "classify", "answered", "base")
ANSWERED_STRENGTH_WEIGHT = require("omr", "classify", "answered", "strength_weight")
ANSWERED_MARGIN_WEIGHT = require("omr", "classify", "answered", "margin_weight")
ANSWERED_CAP = require("omr", "classify", "answered", "cap")
BLANK_MARGIN_WINDOW = require("omr", "classify", "blank", "margin_window")
BLANK_BASE = require("omr", "classify", "blank", "base")
BLANK_SEPARATION_BONUS = require("omr", "classify", "blank", "separation_bonus")
BLANK_HIGH_BEST = require("omr", "classify", "blank", "high_best_threshold")
BLANK_HIGH_PENALTY = require("omr", "classify", "blank", "high_best_penalty")
BLANK_MID_BEST = require("omr", "classify", "blank", "mid_best_threshold")
BLANK_MID_PENALTY = require("omr", "classify", "blank", "mid_best_penalty")
BLANK_FLOOR = require("omr", "classify", "blank", "floor")
BLANK_CAP = require("omr", "classify", "blank", "cap")


def _confidence(best: float, margin: float) -> float:
    """把填涂强度和领先差距映射为可复核置信度。"""
    return max(0.0, min(ANSWERED_CAP, ANSWERED_BASE + best * ANSWERED_STRENGTH_WEIGHT + margin * ANSWERED_MARGIN_WEIGHT))


def _blank_confidence(best: float, margin: float) -> float:
    """空白判定置信度。

    同一题所有选项分数越接近（margin 越小），越说明只有印刷字母/边框
    造成的均匀底色，可以高置信判定为空白；若某个选项明显偏高，则
    降低置信度交给人工复核。
    """
    separation_score = max(0.0, min(BLANK_MARGIN_WINDOW, BLANK_MARGIN_WINDOW - margin)) / BLANK_MARGIN_WINDOW
    score = BLANK_BASE + separation_score * BLANK_SEPARATION_BONUS
    if best > BLANK_HIGH_BEST:
        score -= BLANK_HIGH_PENALTY
    elif best > BLANK_MID_BEST:
        score -= BLANK_MID_PENALTY
    return max(BLANK_FLOOR, min(BLANK_CAP, score))


def classify_question(number: int, question_type: str, options: list[BubbleFeature]) -> QuestionResult:
    if not options:
        return QuestionResult(number, "", "missing", 0.0, 0.0, [], "模板中没有该题的选项坐标")

    ordered = sorted(options, key=lambda option: option.score, reverse=True)
    best = ordered[0]
    second = ordered[1] if len(ordered) > 1 else None
    margin = best.score - (second.score if second else 0.0)
    relative_threshold = max(MARKED_THRESHOLD, best.score * RELATIVE_RATIO)
    marked = [option for option in options if option.score >= relative_threshold]
    possible = [option for option in options if option.score >= POSSIBLE_THRESHOLD]

    if question_type == "multiple":
        return _classify_multiple(number, options, marked, possible, best, margin)
    return _classify_single(number, options, marked, best, second, margin)


def _classify_single(
    number: int,
    options: list[BubbleFeature],
    marked: list[BubbleFeature],
    best: BubbleFeature,
    second: BubbleFeature | None,
    margin: float,
) -> QuestionResult:
    if len(marked) == 1 and margin >= MIN_MARGIN:
        answer = marked[0].option
        return QuestionResult(
            number,
            answer,
            "answered",
            _confidence(marked[0].score, margin),
            margin,
            options,
            f"{answer} 填涂强度 {marked[0].score:.2f}，领先 {margin:.2f}",
        )

    if len(marked) > 1:
        answer = "".join(option.option for option in marked)
        return QuestionResult(
            number,
            answer,
            "multiple",
            MULTIPLE_CONFIDENCE,
            margin,
            options,
            f"检测到 {len(marked)} 个明显填涂选项，单选题需人工复核",
        )

    if best.score < POSSIBLE_THRESHOLD or (not marked and margin < MIN_MARGIN):
        return QuestionResult(
            number,
            "",
            "blank",
            _blank_confidence(best.score, margin),
            margin,
            options,
            f"最高填涂强度仅 {best.score:.2f}，判定为未作答",
        )

    if best.score >= WEAK_SCORE and margin >= WEAK_MARGIN:
        return QuestionResult(
            number,
            best.option,
            "ambiguous",
            min(AMBIGUOUS_CAP, _confidence(best.score, margin)),
            margin,
            options,
            f"{best.option} 可能是浅涂或部分填涂，需人工确认",
        )

    if len(marked) == 1 and second is not None:
        return QuestionResult(
            number,
            marked[0].option,
            "ambiguous",
            AMBIGUOUS_CLOSE_CONFIDENCE,
            margin,
            options,
            f"{marked[0].option} 与 {second.option} 的填涂差距不足，需人工确认",
        )

    return QuestionResult(
        number,
        "",
        "ambiguous",
        AMBIGUOUS_FALLBACK_CONFIDENCE,
        margin,
        options,
        f"最高填涂强度 {best.score:.2f}，处于存疑区间",
    )


def _classify_multiple(
    number: int,
    options: list[BubbleFeature],
    marked: list[BubbleFeature],
    possible: list[BubbleFeature],
    best: BubbleFeature,
    margin: float,
) -> QuestionResult:
    if marked:
        selected = {option.option for option in marked}
        uncertain = [option for option in possible if option.option not in selected]
        answer = "".join(option.option for option in marked)
        if uncertain:
            return QuestionResult(
                number,
                answer,
                "ambiguous",
                AMBIGUOUS_MULTIPLE_CONFIDENCE,
                margin,
                options,
                f"已识别 {answer}，另有 {''.join(option.option for option in uncertain)} 处于存疑区间",
            )
        weakest = min(option.score for option in marked)
        unmarked_best = max((option.score for option in options if option.option not in selected), default=0.0)
        separation = weakest - unmarked_best
        return QuestionResult(
            number,
            answer,
            "answered",
            _confidence(weakest, max(0.0, separation)),
            separation,
            options,
            f"识别到多选 {answer}，最弱填涂强度 {weakest:.2f}",
        )

    if best.score < POSSIBLE_THRESHOLD or (not marked and margin < MIN_MARGIN):
        return QuestionResult(
            number,
            "",
            "blank",
            _blank_confidence(best.score, margin),
            margin,
            options,
            f"最高填涂强度仅 {best.score:.2f}，判定为未作答",
        )

    return QuestionResult(
        number,
        best.option,
        "ambiguous",
        AMBIGUOUS_CLOSE_CONFIDENCE,
        margin,
        options,
        f"{best.option} 可能是浅涂或部分填涂，需人工确认",
    )
