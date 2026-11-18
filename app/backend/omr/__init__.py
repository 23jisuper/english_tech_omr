"""固定模板传统 OMR 模块。"""

from .engine import recognize_choice_sheet
from .models import QuestionResult
from .registry import BUILTIN_TEMPLATES, BUILTIN_TEMPLATE_KEYS
from .template import QUESTIONS, TEMPLATE_NAME

__all__ = [
    "QUESTIONS",
    "TEMPLATE_NAME",
    "BUILTIN_TEMPLATES",
    "BUILTIN_TEMPLATE_KEYS",
    "QuestionResult",
    "recognize_choice_sheet",
]
