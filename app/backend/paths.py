"""运行路径解析：兼容源码运行与 PyInstaller 打包后的 exe。"""
import sys
from pathlib import Path

FROZEN = bool(getattr(sys, "frozen", False))
RESOURCE_ROOT = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
APP_ROOT = Path(sys.executable).resolve().parent if FROZEN else RESOURCE_ROOT
