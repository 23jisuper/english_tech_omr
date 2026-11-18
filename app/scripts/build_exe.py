"""用 PyInstaller 把后端 + 前端 dist + 默认配置打成单个可执行文件（不含任何源码）。

产物：
  build/exe/EnglishGrading.exe                       —— 双击即可运行（前端与默认配置已内嵌）
  release/英语智评-v<版本>-win64-日期.zip             —— 仅 exe + 使用说明

配置分层：exe 内嵌脱敏默认配置；高级用户可在 exe 同级创建 config.local.yaml 覆盖；
旧版遗留的外置 config.yaml 仍优先生效（兼容升级）。密钥走网页「模型与设置」页存 data/。
"""
import re
import shutil
import subprocess
import sys
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXE_NAME = "EnglishGrading"

# 发布版 config.yaml 的登录段：不含任何密码，接收方首次启动在网页上初始化。
SANITIZED_AUTH_BLOCK = (
    "  # 登录鉴权：首次启动浏览器会要求设置密码（加盐哈希存于 data/，本文件不含密码）\n"
    "  auth:\n    username: teacher\n    password: \"\"\n"
)


def app_version() -> str:
    try:
        import yaml
        config = yaml.safe_load((ROOT / "config.yaml").read_text(encoding="utf-8")) or {}
        return str((config.get("app") or {}).get("version") or "1.0.0")
    except Exception:
        return "1.0.0"


def sanitize_config(text: str) -> str:
    """发布版 config.yaml：清掉登录密码（含真实账号），避免秘密随包分发。"""
    return re.sub(
        r"  # 登录账号.*\n  auth:\n    username: [^\n]*\n    password: [^\n]*\n",
        SANITIZED_AUTH_BLOCK,
        text,
        count=1,
    )


def ensure_pyinstaller() -> None:
    try:
        import PyInstaller  # noqa: F401
    except ImportError:
        print("首次构建：安装 PyInstaller ...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "pyinstaller"])


def embed_config() -> Path:
    """生成脱敏后的内嵌配置（auth 段不含密码）。

    文件必须命名为 config.yaml：--add-data 的目标目录保留源文件名，
    exe 运行时 config.py 从解包目录（sys._MEIPASS）读取 config.yaml。
    """
    embed_dir = ROOT / "build" / "pyinstaller" / "embed"
    embed_dir.mkdir(parents=True, exist_ok=True)
    target = embed_dir / "config.yaml"
    target.write_text(sanitize_config((ROOT / "config.yaml").read_text(encoding="utf-8")), encoding="utf-8")
    return target


def build_exe() -> Path:
    dist = ROOT / "dist"
    if not (dist / "index.html").exists():
        sys.exit("未找到 dist/index.html：请先执行 npm run build 构建前端。")
    hidden = [
        "uvicorn.logging", "uvicorn.loops", "uvicorn.loops.auto",
        "uvicorn.protocols", "uvicorn.protocols.http", "uvicorn.protocols.http.auto",
        "uvicorn.protocols.websockets", "uvicorn.protocols.websockets.auto",
        "uvicorn.lifespan", "uvicorn.lifespan.on", "uvicorn.lifespan.off",
    ]
    # 构建环境（conda）里的大量无关包会被连带扫描/打包，显式排除。
    # 运行时只用：fastapi/pydantic/uvicorn/PIL/numpy/yaml/dotenv/multipart + 标准库。
    excludes = [
        "PyQt5", "PyQt6", "PySide2", "PySide6", "shiboken2", "shiboken6",
        "matplotlib", "tkinter", "IPython", "sphinx", "pytest", "httpx",
        "jupyter", "notebook", "nbformat", "black", "yapf_third_party",
        "zmq", "tornado", "cryptography", "nacl", "paramiko", "psutil",
        "docutils", "pygments", "jedi", "parso", "setuptools", "pyqtgraph",
        "cv2", "torch", "tensorflow", "pandas", "streamlit",
    ]
    cmd = [
        sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
        "--onefile", "--console", "--name", EXE_NAME,
        "--distpath", str(ROOT / "build" / "exe"),
        "--workpath", str(ROOT / "build" / "pyinstaller"),
        "--specpath", str(ROOT / "build" / "pyinstaller"),
        "--add-data", f"{dist};dist",
        "--add-data", f"{embed_config()};.",
        "--paths", str(ROOT),
    ]
    for module in hidden:
        cmd += ["--hidden-import", module]
    # PyMuPDF（答题卡 PDF 渲染）带二进制扩展与数据文件，需要整体收集
    cmd += ["--collect-all", "fitz"]
    for module in excludes:
        cmd += ["--exclude-module", module]
    cmd.append(str(ROOT / "scripts" / "server_entry.py"))
    print("开始打包（约 1-3 分钟）...")
    subprocess.check_call(cmd, cwd=ROOT)
    exe = ROOT / "build" / "exe" / f"{EXE_NAME}.exe"
    if not exe.exists():
        sys.exit("打包失败：未找到输出 exe。")
    return exe


def package(exe: Path, version: str) -> Path:
    out_dir = ROOT / "release"
    out_dir.mkdir(exist_ok=True)
    staging = out_dir / "独立版"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir()
    shutil.copy2(exe, staging / exe.name)
    (staging / "使用说明.txt").write_text(
        f"英语智评 · AI 答题卡批改系统 v{version}（独立版，无需安装环境）\n"
        "==================================================\n\n"
        "一、启动\n"
        "  双击 EnglishGrading.exe，控制台会显示服务地址并自动打开浏览器。\n"
        "  如被杀毒软件或 SmartScreen 拦截，选择\"仍要运行\"即可（未签名 exe 的正常提示）。\n"
        "  停止服务：在控制台窗口按 Ctrl+C，或直接关闭窗口。\n\n"
        "二、首次使用\n"
        "  打开页面后会要求为账号 teacher 设置登录密码（至少 6 位），设置后即可登录。\n"
        "  密码以加密形式保存在本机 data/ 文件夹，不会出现在任何配置文件里。\n\n"
        "三、模型配置\n"
        "  登录后进入「模型与设置」：填写接口地址（Base URL）、API Key、模型名，\n"
        "  点\"测试连接\"验证通过后保存。密钥仅保存在本机 data/ 中。\n\n"
        "四、数据与隐私\n"
        "  所有数据（试卷、成绩、答题卡图片）自动保存在本目录 data/ 文件夹，\n"
        "  备份只需复制该文件夹；请勿把含学生数据的 data/ 目录对外分发。\n\n"
        "五、升级版本\n"
        "  用新版的 EnglishGrading.exe 覆盖旧文件即可，data/ 自动保留。\n\n"
        "六、局域网访问\n"
        "  同事用自己电脑或手机浏览器访问 http://<本机IP>:8000 即可\n"
        "  （Windows 防火墙需放行 8000 端口；iPhone 相机建议设置为\"兼容性最佳\"）。\n\n"
        "七、高级调参（可选）\n"
        "  识别参数等默认配置已内嵌在 exe 中，一般无需修改。\n"
        "  确有需要时，可在 exe 同级创建 config.local.yaml 覆盖个别配置项，重启生效。\n",
        encoding="utf-8",
    )
    zip_path = out_dir / f"英语智评-v{version}-win64-{date.today():%Y%m%d}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file in sorted(staging.iterdir()):
            zf.write(file, f"英语智评/{file.name}")
    # 强制自查：发布包只允许 exe 与使用说明，杜绝学生数据/密钥/配置外泄。
    names = {info.filename for info in zipfile.ZipFile(zip_path).infolist()}
    expected = {f"英语智评/{exe.name}", "英语智评/使用说明.txt"}
    if names != expected:
        shutil.rmtree(staging)
        sys.exit(f"打包自查失败：zip 内容异常 {sorted(names - expected)}，已中止。")
    shutil.rmtree(staging)
    return zip_path


def main() -> None:
    ensure_pyinstaller()
    version = app_version()
    exe = build_exe()
    zip_path = package(exe, version)
    print(f"\nexe：{exe}（{exe.stat().st_size / 1024 / 1024:.1f} MB）")
    print(f"发布包：{zip_path}（{zip_path.stat().st_size / 1024 / 1024:.1f} MB）")
    print("包内不含源码与密码；接收方首次启动时在网页上设置登录密码。")


if __name__ == "__main__":
    main()
