"""按 config.yaml release 段的配置生成发布压缩包。

用法：python scripts/package_release.py（或双击 package.bat）

排除项（任何模式都排除）：
  node_modules / data（学生数据与成绩）/ .env（API 密钥）/
  __pycache__ / .pytest_cache / .git / release / dev 脚本与前端工程配置

模式（config.yaml release.mode）：
  full = 含 backend/tests 与 README，面向开发者
  lite = 仅运行所需文件，面向使用者，体积最小
"""
import sys
import zipfile
from datetime import date
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent

EXCLUDE_DIRS = {"__pycache__", ".pytest_cache", ".git", ".vite", "node_modules", "data", "release", ".trae", ".vscode"}
EXCLUDE_FILES = {".env", ".DS_Store", ".gitignore", ".dockerignore"}
# 前端工程与开发配置：接收方不需要（前端已构建为 dist，依赖走 requirements.txt）
DEV_ONLY_FILES = {"package.json", "package-lock.json", "vite.config.ts", "tailwind.config.js", "postcss.config.js",
                  "tsconfig.json", "tsconfig.app.json", "tsconfig.node.json", "eslint.config.js",
                  "components.json", "index.html", "start-dev.bat", "start-dev.sh", "template-info.md"}


def collect_files(root: Path, mode: str, release_config: dict):
    """返回 [(源路径, 包内路径)] 列表。"""
    files: list[tuple[Path, str]] = []

    # 根目录直有文件
    root_files = ["config.yaml", "requirements.txt", "start.bat", ".env.example"]
    if mode == "full":
        root_files.append("README.md")
    for name in root_files:
        path = root / name
        if path.exists():
            files.append((path, name))

    # backend 与 dist 目录整体拷贝（backend/tests 仅 full 模式）
    for top in ("backend", "dist"):
        for path in sorted((root / top).rglob("*")):
            if path.is_dir():
                continue
            rel = path.relative_to(root)
            parts = rel.parts
            if any(part in EXCLUDE_DIRS for part in parts):
                continue
            if path.name in EXCLUDE_FILES or path.suffix == ".pyc":
                continue
            if mode == "lite" and "tests" in parts:
                continue
            files.append((path, rel.as_posix()))

    # 便携 Python 运行时（build_runtime.bat 的产物），bundle_runtime: true 时附带
    if release_config.get("bundle_runtime", True) and (root / "runtime" / "python" / "python.exe").exists():
        for path in sorted((root / "runtime").rglob("*")):
            if path.is_file() and "__pycache__" not in path.parts:
                files.append((path, path.relative_to(root).as_posix()))
    return files


def main():
    config = yaml.safe_load((ROOT / "config.yaml").read_text(encoding="utf-8")) or {}
    release = config.get("release") or {}
    mode = str(release.get("mode", "full")).lower()
    if mode not in {"full", "lite"}:
        sys.exit(f"release.mode 配置无效：{mode}（可选 full | lite）")
    zip_name = str(release.get("zip_name", "英语智评"))

    files = collect_files(ROOT, mode, release)
    out_dir = ROOT / "release"
    out_dir.mkdir(exist_ok=True)
    out_path = out_dir / f"{zip_name}-{mode}-{date.today():%Y%m%d}.zip"

    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for src, arcname in files:
            zf.write(src, f"{zip_name}/{arcname}")

    size_mb = out_path.stat().st_size / 1024 / 1024
    print(f"模式：{mode}")
    print(f"文件数：{len(files)}")
    print(f"输出：{out_path}（{size_mb:.2f} MB）")
    print("已排除：node_modules、data（学生数据）、.env（密钥）、测试缓存")
    if mode == "lite":
        print("lite 模式未包含后端测试与 README")


if __name__ == "__main__":
    main()
