@echo off
chcp 65001 >nul
cd /d %~dp0
title 英语智评 · 打包独立可执行文件

echo 将后端与前端打包为单个 exe（不含源码，接收方双击即用）
echo.
python scripts\build_exe.py
echo.
pause
