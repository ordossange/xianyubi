@echo off
chcp 65001 >nul
echo ============================================
echo   AutoJS6 MCP 一键重连（数据线）
echo ============================================
echo.

echo [1/3] 检查数据线连接...
adb devices
echo.

echo [2/3] 建立端口转发 127.0.0.1:9637 -^> 手机 9637...
adb forward tcp:9637 tcp:9637
echo.

echo [3/3] 启动手机 MCP 服务...
adb shell am startservice -n io.github.supermonster003.autojs6.plugin.mcp.server/.McpServerService
timeout /t 2 >nul
echo.

echo 检查服务状态:
adb shell "netstat -an 2>/dev/null | grep 9637 | grep LISTEN"
echo.

if errorlevel 1 (
    echo [警告] 服务未监听，请在手机上打开 AutoJS6 -^> 抽屉 -^> MCP Server 插件
) else (
    echo [成功] MCP 服务已就绪，可在 VS Code Roo Cline 中使用
)
echo.
pause
