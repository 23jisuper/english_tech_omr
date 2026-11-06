"""统一配置加载器。

项目所有可调参数都集中在项目根目录的 config.yaml（见文件内注释）。
本模块在导入时读取一次并缓存；各业务模块从这里取常量，不再散落魔法数字。

密钥类配置（AI_API_KEY 等）不在此处，仍由 .env 经 ai_service 读取。
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from .paths import APP_ROOT

CONFIG_PATH = APP_ROOT / "config.yaml"


class ConfigError(RuntimeError):
    """配置文件缺失或关键项非法时抛出。"""


@lru_cache(maxsize=1)
def load_config() -> dict[str, Any]:
    if not CONFIG_PATH.is_file():
        raise ConfigError(f"配置文件不存在：{CONFIG_PATH}")
    with CONFIG_PATH.open(encoding="utf-8") as handle:
        data = yaml.safe_load(handle)
    if not isinstance(data, dict):
        raise ConfigError(f"配置文件格式非法：{CONFIG_PATH}")
    return data


def get(*keys: str, default: Any = None) -> Any:
    """按嵌套键读取配置，例如 get("omr", "classify", "marked_threshold")。"""
    node: Any = load_config()
    for key in keys:
        if not isinstance(node, dict) or key not in node:
            return default
        node = node[key]
    return node


def require(*keys: str) -> Any:
    """按嵌套键读取配置，缺失时立即报错（启动期 fail-fast）。"""
    value = get(*keys)
    if value is None:
        raise ConfigError(f"配置文件缺少项：{'.'.join(keys)}（{CONFIG_PATH}）")
    return value
