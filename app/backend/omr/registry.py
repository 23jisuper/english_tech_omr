"""内置答题卡模板注册表。

新增内置模板时：在 omr/ 下新建 template_xxx.py（暴露 TEMPLATE_NAME、
TEMPLATE_WIDTH/HEIGHT、CANONICAL_ANCHORS、QUESTIONS），然后登记到 BUILTIN_TEMPLATES。
数据库 sheets 表中 template_key 等于这些 key 的记录视为内置模板，无需标定。
"""
from __future__ import annotations

from . import template, template_v2

BUILTIN_TEMPLATES = {
    template.TEMPLATE_NAME: template,
    template_v2.TEMPLATE_NAME: template_v2,
}

BUILTIN_TEMPLATE_KEYS = tuple(BUILTIN_TEMPLATES)
