"""统一配置加载器。

配置分层（后者覆盖前者，深合并）：
- 内嵌默认：exe 内打包的 config.yaml（build_exe.py 写入，脱敏后随 exe 分发）；
- 高级覆盖：exe/项目同级 config.local.yaml，可选，用户自行创建才生效；
- 兼容旧版：exe/项目同级 config.yaml（老版本升级后遗留的外置配置）。

开发模式（源码运行）只读项目根目录 config.yaml，行为与旧版一致。

密钥类配置（AI_API_KEY 等）不在此处，仍由 .env 经 ai_service 读取。
"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from .paths import APP_ROOT, FROZEN, RESOURCE_ROOT

CONFIG_PATH = APP_ROOT / "config.yaml"
LOCAL_OVERRIDE_PATH = APP_ROOT / "config.local.yaml"


class ConfigError(RuntimeError):
    """配置文件缺失或关键项非法时抛出。"""


def _candidate_paths() -> list[Path]:
    if not FROZEN:
        return [CONFIG_PATH]
    # exe 运行：按优先级从低到高返回——内嵌默认 → 旧版遗留 config.yaml → config.local.yaml。
    candidates = [RESOURCE_ROOT / "config.yaml", CONFIG_PATH, LOCAL_OVERRIDE_PATH]
    seen: set[Path] = set()
    ordered: list[Path] = []
    for path in candidates:
        resolved = path.resolve()
        if resolved not in seen:
            seen.add(resolved)
            ordered.append(path)
    return ordered


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> None:
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            _deep_merge(base[key], value)
        else:
            base[key] = value


@lru_cache(maxsize=1)
def load_config() -> dict[str, Any]:
    paths = [path for path in _candidate_paths() if path.is_file()]
    if not paths:
        raise ConfigError(f"配置文件不存在：{CONFIG_PATH}（exe 内嵌配置缺失或源码目录不完整）")
    merged: dict[str, Any] = {}
    for path in paths:  # paths 已按优先级从低到高排列，后读的覆盖先读的
        with path.open(encoding="utf-8") as handle:
            data = yaml.safe_load(handle)
        if not isinstance(data, dict):
            raise ConfigError(f"配置文件格式非法：{path}")
        _deep_merge(merged, data)
    return merged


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
