"""PyInstaller 打包入口：起服务 → 自动打开浏览器（打包为 EnglishGrading.exe）。"""
import multiprocessing
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser

import uvicorn

from backend.config import get


def pick_port(preferred: int, fallback_start: int, fallback_count: int) -> int:
    for port in [preferred] + list(range(fallback_start, fallback_start + fallback_count)):
        with socket.socket() as sock:
            try:
                sock.bind(("0.0.0.0", port))
            except OSError:
                continue
            return port
    sys.exit(f"{preferred} 与 {fallback_start}~{fallback_start + fallback_count - 1} 端口均被占用，请关闭占用程序后重试")


def open_browser_when_ready(server: uvicorn.Server, port: int) -> None:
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


def main() -> None:
    multiprocessing.freeze_support()
    preferred = int(get("server", "preferred_port", default=8000))
    fallback_start = int(get("server", "fallback_port_start", default=8100))
    fallback_count = int(get("server", "fallback_port_count", default=20))
    port = pick_port(preferred, fallback_start, fallback_count)

    from backend.main import app

    server = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=port, log_level="warning"))

    print("=" * 46)
    print("  英语智评 · AI 答题卡批改系统")
    print(f"  地址：http://localhost:{port}")
    print("  登录账号见 config.yaml（app.auth 段）")
    print("  停止服务：在本窗口按 Ctrl+C 或直接关闭本窗口")
    print("=" * 46 + "\n")

    threading.Thread(target=open_browser_when_ready, args=(server, port), daemon=True).start()
    try:
        server.run()
    except KeyboardInterrupt:
        server.should_exit = True
    print("\n服务已停止，数据保存在 data/ 目录。")


if __name__ == "__main__":
    main()
