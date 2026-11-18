"""英语期中答题卡模板坐标（english-standard-v2）。

坐标来自 2026-2027 学年八年级英语期中答题卡的 2323 × 3560 参考扫描件。
x/y 是选项框中心，宽高是印刷选项框（如 [A]）的外框尺寸；
识别时会按 roi.inner_ratio 进一步收缩为中心 ROI。

版式：
- 单选题第一块：1-15 三选项（A-C），21-24 四选项；
- 第二块：25-43 四选项；第三块：55-72 四选项；第四块：73-82 七选项（A-G）；
- 16-20、44-49 为填空题（手写区），不在本模板内。
"""
from __future__ import annotations

from .models import BubbleSpec, QuestionSpec

TEMPLATE_NAME = "english-standard-v2"
TEMPLATE_WIDTH = 2323.0
TEMPLATE_HEIGHT = 3560.0
# 四角黑色定位块中心（左上、右上、左下、右下）。
CANONICAL_ANCHORS = ((103.5, 168.0), (2214.0, 148.0), (102.5, 3404.5), (2222.5, 3408.5))
LETTERS = "ABCDEFG"

BUBBLE_WIDTH = 55.0
BUBBLE_HEIGHT = 39.0
OPTION_PITCH = 70.0


def _question(number: int, first_x: float, y: float, count: int) -> tuple[BubbleSpec, ...]:
    return tuple(
        BubbleSpec(LETTERS[index], first_x + index * OPTION_PITCH, y, BUBBLE_WIDTH, BUBBLE_HEIGHT)
        for index in range(count)
    )


def _choice_centers() -> dict[int, tuple[BubbleSpec, ...]]:
    output: dict[int, tuple[BubbleSpec, ...]] = {}

    # 第一块：1-12 / 13-15 三选项，21-24 四选项。
    rows1 = (1412.5, 1473.3, 1534.2, 1595.0)
    for col, first in enumerate((1, 5, 9, 13)):
        for row, y in enumerate(rows1):
            number = first + row
            if number > 15:
                break
            output[number] = _question(number, (287.0, 606.0, 922.0, 1238.0)[col], y, 3)
    for row, y in enumerate(rows1):
        output[21 + row] = _question(21 + row, 1558.0, y, 4)

    # 第二块：25-43 四选项。
    rows2 = (1717.0, 1777.7, 1838.3, 1899.0)
    for col, first in enumerate((25, 29, 33, 37, 41)):
        for row, y in enumerate(rows2):
            number = first + row
            if number > 43:
                break
            output[number] = _question(number, (287.0, 672.0, 1053.0, 1436.0, 1823.0)[col], y, 4)

    # 第三块：55-72 四选项。
    rows3 = (2017.0, 2077.5, 2138.0, 2198.5)
    for col, first in enumerate((55, 59, 63, 67, 71)):
        for row, y in enumerate(rows3):
            number = first + row
            if number > 72:
                break
            output[number] = _question(number, (286.0, 672.0, 1053.0, 1436.0, 1824.0)[col], y, 4)

    # 第四块：73-82 七选项。
    rows4 = (2319.0, 2379.8, 2440.7, 2501.5)
    for col, first in enumerate((73, 77, 81)):
        for row, y in enumerate(rows4):
            number = first + row
            if number > 82:
                break
            output[number] = _question(number, (286.0, 880.0, 1469.0)[col], y, 7)
    return output


QUESTIONS = {
    number: QuestionSpec(number, bubbles)
    for number, bubbles in _choice_centers().items()
}
