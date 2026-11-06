"""双击 start.bat 的启动器：检查依赖 → 选择端口 → 起服务 → 自动打开浏览器。

- 依赖缺失时自动 pip install -r requirements.txt（首次运行需要联网）；
- 端口读取 config.yaml 的 server 段：首选 8000，被占用时自动回退 8100+；
- 服务就绪后自动用默认浏览器打开，控制台 Ctrl+C 停止。
"""
import os
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

# 模块名 -> pip 包名（requirements.txt 中的名称）
REQUIRED = [
    ("fastapi", "fastapi"),
    ("uvicorn", "uvicorn"),
    ("multipart", "python-multipart"),
    ("PIL", "pillow"),
    ("numpy", "numpy"),
    ("dotenv", "python-dotenv"),
    ("yaml", "pyyaml"),
]


def ensure_dependencies() -> None:
    missing = [pkg for mod, pkg in REQUIRED if not _importable(mod)]
    if not missing:
        return
    print(f"首次运行，正在安装缺失依赖：{', '.join(missing)}")
    print("（仅需一次，之后离线也可启动）\n")
    code = subprocess.call([sys.executable, "-m", "pip", "install", "-r", str(ROOT / "requirements.txt")])
    if code != 0:
        sys.exit("依赖安装失败：请检查网络后重试，或手动执行 pip install -r requirements.txt")


def _importable(module: str) -> bool:
    try:
        __import__(module)
        return True
    except ImportError:
        return False


def pick_port(preferred: int, fallback_start: int, fallback_count: int) -> int:
    candidates = [preferred] + list(range(fallback_start, fallback_start + fallback_count))
    for port in candidates:
        with __import__("socket").socket() as sock:
            try:
                sock.bind(("0.0.0.0", port))
            except OSError:
                continue
            return port
    sys.exit(f"{preferred} 与 {fallback_start}~{fallback_start + fallback_count - 1} 端口均被占用，请关闭占用程序后重试")


def main() -> None:
    ensure_dependencies()
    if not (ROOT / "dist").is_dir():
        sys.exit("未找到 dist 目录：请使用完整发布包，或在开发机执行 npm run build 后重新打包")

    from backend.config import get

    preferred = int(get("server", "preferred_port", default=8000))
    fallback_start = int(get("server", "fallback_port_start", default=8100))
    fallback_count = int(get("server", "fallback_port_count", default=20))
    port = pick_port(preferred, fallback_start, fallback_count)

    import uvicorn
    from backend.main import app

    server = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=port, log_level="warning"))

    def open_browser_when_ready() -> None:
        url = f"http://localhost:{port}"
        for _ in range(100):
            try:
                urllib.request.urlopen(f"{url}/api/health", timeout=1)
                break
            except Exception:
                if server.should_exit:
                    return
                time.sleep(0.2)
        print(f"\n服务已就绪，浏览器即将打开：{url}")
        print("局域网同事访问：http://<本机IP>:" f"{port}（需在防火墙放行该端口）")
        if not os.getenv("NO_BROWSER"):
            webbrowser.open(url)

    print("=" * 46)
    print("  英语智评 · AI 答题卡批改系统")
    print(f"  地址：http://localhost:{port}")
    print("  默认账号 teacher / 123456（config.yaml 可改）")
    print("  停止服务：在本窗口按 Ctrl+C")
    print("=" * 46 + "\n")

    threading.Thread(target=open_browser_when_ready, daemon=True).start()
    try:
        server.run()
    except KeyboardInterrupt:
        server.should_exit = True
    print("\n服务已停止，数据保存在 data/ 目录。")


if __name__ == "__main__":
    main()
