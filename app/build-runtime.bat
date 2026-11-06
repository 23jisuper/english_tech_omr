@echo off
chcp 65001 >nul
cd /d %~dp0
title 英语智评 · 构建便携运行时

echo 构建随包分发的便携 Python 运行时（约需几分钟，仅构建机器执行一次）
echo.
python scripts\build_runtime.py
echo.
pause
