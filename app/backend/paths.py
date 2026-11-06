"""运行路径解析：兼容源码运行与 PyInstaller 打包后的 exe 运行。

- 源码运行：APP_ROOT = 项目根目录（backend 的上级目录），即 config.yaml / data / dist 所在地；
- exe 运行：APP_ROOT = exe 所在目录（可写，用户把 config.yaml 放在这里，data/ 也生成在这里），
  RESOURCE_ROOT = PyInstaller 运行时解包目录（内含打包进去的 dist 前端等只读资源）。
"""
import sys
from pathlib import Path

FROZEN = bool(getattr(sys, "frozen", False))
RESOURCE_ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
APP_ROOT = Path(sys.executable).resolve().parent if FROZEN else RESOURCE_ROOT
