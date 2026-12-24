@echo off
setlocal
chcp 65001 >nul
title 影谷长卷 · 四时入画（十二关完整流程版）

cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [提示] 未检测到 Node.js 运行环境，请先安装 Node.js 18+ 后双击运行。
  pause
  exit /b 1
)

echo.
echo   正在展卷启动《影谷长卷 · 十二关完整流程版》，请稍候...
node "tools/fullgame/launch_server.mjs" %*
if errorlevel 1 (
  echo.
  echo [异常] 画卷服务意外退出，请检查上方错误信息。
  pause
  exit /b 1
)
