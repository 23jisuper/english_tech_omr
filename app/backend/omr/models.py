"""固定模板 OMR 的数据模型。"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

QuestionType = Literal["single", "multiple"]
OptionStatus = Literal["marked", "unmarked", "ambiguous"]
QuestionStatus = Literal["answered", "blank", "multiple", "ambiguous", "missing"]


@dataclass(frozen=True)
class BubbleSpec:
    """标准模板中的一个选项框。"""

    option: str
    x: float
    y: float
    width: float
    height: float


@dataclass(frozen=True)
class QuestionSpec:
    """标准模板中的一道选择题。"""

    number: int
    bubbles: tuple[BubbleSpec, ...]


@dataclass(frozen=True)
class BubbleFeature:
    """单个选项 ROI 的可解释填涂特征。"""

    option: str
    bbox: tuple[int, int, int, int]
    fill_ratio: float
    dark_ratio: float
    contrast: float
    score: float
    status: OptionStatus


@dataclass
class QuestionResult:
    """单题识别结果。"""

    number: int
    answer: str
    status: QuestionStatus
    confidence: float
    margin: float
    options: list[BubbleFeature] = field(default_factory=list)
    reason: str = ""

    def to_dict(self) -> dict:
        return {
            "number": self.number,
            "answer": self.answer,
            "status": self.status,
            "confidence": round(self.confidence, 4),
            "margin": round(self.margin, 4),
            "reason": self.reason,
            "options": [
                {
                    "option": option.option,
                    "bbox": list(option.bbox),
                    "fillRatio": round(option.fill_ratio, 4),
                    "darkRatio": round(option.dark_ratio, 4),
                    "contrast": round(option.contrast, 2),
                    "score": round(option.score, 4),
                    "status": option.status,
                }
                for option in self.options
            ],
        }


@dataclass(frozen=True)
class AlignmentResult:
    """四角定位结果。"""

    anchors: tuple[tuple[float, float], ...]
    scale_x: float
    scale_y: float
    confidence: float

    def to_dict(self) -> dict:
        return {
            "anchors": [[round(x, 2), round(y, 2)] for x, y in self.anchors],
            "scaleX": round(self.scale_x, 4),
            "scaleY": round(self.scale_y, 4),
            "confidence": round(self.confidence, 4),
        }
