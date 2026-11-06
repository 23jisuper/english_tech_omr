@echo off
chcp 65001 >nul
cd /d %~dp0
title 英语智评 · 打包发布

echo 按当前模式打包发布（模式在 config.yaml 的 release.mode 切换：full / lite）
echo.
python scripts\package_release.py
echo.
pause
