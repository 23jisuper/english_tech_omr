"""构建便携 Python 运行时（runtime/python/），供打包时随包分发。

产物：runtime/python/ = 官方嵌入式 Python + requirements.txt 全部依赖。
接收方无需安装 Python、无需联网。运行一次即可，重复运行会跳过。
"""
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNTIME = ROOT / "runtime" / "python"
# 嵌入式版本与本机 Python 同为 3.12（二进制 wheel 按 cp312 通用）
EMBED_URL = "https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip"


def download_runtime() -> None:
    marker = RUNTIME / "python.exe"
    if marker.exists():
        print("运行时已存在，跳过下载。如需重建请删除 runtime/ 目录。")
        return
    zip_path = ROOT / "runtime" / "python-embed.zip"
    zip_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"下载嵌入式 Python：{EMBED_URL}")
    urllib.request.urlretrieve(EMBED_URL, zip_path)
    with zipfile.ZipFile(zip_path) as zf:
        zf.extractall(RUNTIME)
    zip_path.unlink()
    # 嵌入式 Python 默认不搜索 site-packages，改 ._pth 启用
    pth = RUNTIME / "python312._pth"
    pth.write_text("python312.zip\n.\nLib/site-packages\nimport site\n", encoding="utf-8")


def install_dependencies() -> None:
    site_packages = RUNTIME / "Lib" / "site-packages"
    if (site_packages / "fastapi").exists():
        print("依赖已安装，跳过。如需重建请删除 runtime/ 目录。")
        return
    print("安装依赖到便携运行时（仅本机执行一次，不影响系统环境）...")
    code = subprocess.call([
        sys.executable, "-m", "pip", "install", "--target", str(site_packages),
        "--no-compile", "-r", str(ROOT / "requirements.txt"),
    ])
    if code != 0:
        sys.exit("依赖安装失败，请检查网络后重试。")
    # --target 安装的包不需要 .dist-info 之外的入口脚本；清理无用缓存减小体积
    for cache in site_packages.rglob("__pycache__"):
        _rmtree(cache)


def _rmtree(path: Path) -> None:
    import shutil
    shutil.rmtree(path, ignore_errors=True)


def main() -> None:
    if sys.platform != "win32" or platform_arch() != "64bit":
        sys.exit("便携运行时仅支持 64 位 Windows 构建环境。")
    download_runtime()
    install_dependencies()
    total = sum(f.stat().st_size for f in RUNTIME.rglob("*") if f.is_file())
    print(f"\n完成：{RUNTIME}（{total / 1024 / 1024:.1f} MB）")
    print("接下来运行 package.bat 即可把运行时一起打进发布包。")


def platform_arch() -> str:
    import platform
    return platform.architecture()[0]


if __name__ == "__main__":
    main()
