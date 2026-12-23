"""固定模板传统 OMR 模块。"""

from .engine import recognize_choice_sheet
from .models import QuestionResult
from .registry import SEED_TEMPLATES
from .spec import PageSpec, TemplateSpec, parse_template_spec, spec_to_dict

__all__ = [
    "PageSpec",
    "QuestionResult",
    "SEED_TEMPLATES",
    "TemplateSpec",
    "parse_template_spec",
    "recognize_choice_sheet",
    "spec_to_dict",
]
