"""英语标准答题卡模板坐标。

坐标来自当前项目使用的 897 × 1244 标准模板。x/y 是选项框中心，
宽高是印刷选项框的外框尺寸；识别时会进一步收缩为中心 ROI。
"""
from __future__ import annotations

from .models import BubbleSpec, QuestionSpec

TEMPLATE_NAME = "english-standard-v1"
TEMPLATE_WIDTH = 897.0
TEMPLATE_HEIGHT = 1244.0
CANONICAL_ANCHORS = ((123.5, 153.5), (773.5, 153.5), (123.5, 1149.5), (773.5, 1149.5))
LETTERS = "ABCDEFG"


def _choice_centers() -> dict[int, tuple[BubbleSpec, ...]]:
    output: dict[int, tuple[BubbleSpec, ...]] = {}
    rows = [
        (286, [1, 6, 11, 21]), (307, [2, 7, 12, 22]), (328, [3, 8, 13, 23]),
        (350, [4, 9, 14, 24]), (371, [5, 10, 15, 25]),
        (413, [26, 31, 36, 41]), (434, [27, 32, 37, 42]), (456, [28, 33, 38, 43]),
        (477, [29, 34, 39, 55]), (498, [30, 35, 40, 56]),
        (541, [57, 62, 67]), (562, [58, 63, 68]), (584, [59, 64, 69]),
        (605, [60, 65, 70]), (626, [61, 66, 71]),
    ]
    for y, numbers in rows:
        for start, number in zip((189, 344, 499, 655), numbers):
            output[number] = tuple(
                BubbleSpec(LETTERS[index], start + index * 31, y, 25, 14)
                for index in range(4)
            )
    for row_index, y in enumerate((668, 690, 711, 732, 753)):
        left, right = 72 + row_index, 77 + row_index
        left_count = 4 if left == 72 else 7
        output[left] = tuple(
            BubbleSpec(LETTERS[index], 189 + index * 31, y, 25, 14)
            for index in range(left_count)
        )
        output[right] = tuple(
            BubbleSpec(LETTERS[index], 437 + index * 31, y, 25, 14)
            for index in range(7)
        )
    output[82] = tuple(
        BubbleSpec(LETTERS[index], 189 + index * 31, 796, 25, 14)
        for index in range(7)
    )
    return output


QUESTIONS = {
    number: QuestionSpec(number, bubbles)
    for number, bubbles in _choice_centers().items()
}
