@echo off
setlocal

set "GAME_URL=file:///C:/Users/Administrator/Documents/shadow-valley/%%E5%%BD%%B1%%E8%%B0%%B7%%E9%%95%%BF%%E5%%8D%%B7.html"

if /i "%~1"=="--dry-run" (
  echo --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)
if exist "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%LocalAppData%\Microsoft\Edge\Application\msedge.exe" --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
  start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" --app="%GAME_URL%" --window-size=1440,810
  exit /b 0
)

start "" "%GAME_URL%"
exit /b 0