@echo off
chcp 65001 >nul
cd /d %~dp0
title 英语智评 · AI 答题卡批改

rem 优先使用随包分发的便携运行时（无需安装 Python），否则回退系统 Python
set "PY=python"
if exist "%~dp0runtime\python\python.exe" set "PY=%~dp0runtime\python\python.exe"

"%PY%" scripts\run_app.py
pause
