@echo off
chcp 65001 >nul
title Phone Log - Xianyu Coin
echo ============================================================
echo   Phone runtime log live tail
echo   Source: /sdcard/Download/xianyu_run.log
echo   Press Ctrl+C to quit
echo ============================================================
echo.
:loop
adb start-server >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0watch_log.ps1"
echo.
echo [watcher exited, restarting in 2 seconds...]
timeout /t 2 >nul
goto loop
