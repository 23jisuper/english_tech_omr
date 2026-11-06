"""固定模板传统 OMR 模块。"""

from .engine import recognize_choice_sheet
from .models import QuestionResult
from .template import QUESTIONS, TEMPLATE_NAME

__all__ = ["QUESTIONS", "TEMPLATE_NAME", "QuestionResult", "recognize_choice_sheet"]
