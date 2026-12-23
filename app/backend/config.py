"""统一配置加载器：多层配置深合并，后者覆盖前者。"""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

from .paths import APP_ROOT, FROZEN, RESOURCE_ROOT

CONFIG_PATH = APP_ROOT / "config.yaml"
LOCAL_OVERRIDE_PATH = APP_ROOT / "config.local.yaml"


class ConfigError(RuntimeError):
    pass


def _candidate_paths() -> list[Path]:
    if not FROZEN:
        return [CONFIG_PATH]
    # exe 运行：内嵌默认 → 旧版 config.yaml → config.local.yaml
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
    for path in paths:
        with path.open(encoding="utf-8") as handle:
            data = yaml.safe_load(handle)
        if not isinstance(data, dict):
            raise ConfigError(f"配置文件格式非法：{path}")
        _deep_merge(merged, data)
    return merged


def get(*keys: str, default: Any = None) -> Any:
    node: Any = load_config()
    for key in keys:
        if not isinstance(node, dict) or key not in node:
            return default
        node = node[key]
    return node


def require(*keys: str) -> Any:
    value = get(*keys)
    if value is None:
        raise ConfigError(f"配置文件缺少项：{'.'.join(keys)}（{CONFIG_PATH}）")
    return value
