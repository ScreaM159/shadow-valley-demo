@echo off
setlocal EnableDelayedExpansion
set "PROJECT_DIR=%~dp0"
if "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR:~0,-1%"
set "GODOT_EXE="

for %%D in ("%PROJECT_DIR%\tools\godot4" "%USERPROFILE%\Documents\tools\godot4" "C:\Users\Administrator\Documents\tools\godot4") do (
    if not defined GODOT_EXE if exist "%%~D" (
        for /f "delims=" %%F in ('dir /b /o-n "%%~D\Godot_v4*_win64.exe" 2^>nul') do (
            if not defined GODOT_EXE set "GODOT_EXE=%%~D\%%F"
        )
    )
)

if not defined GODOT_EXE (
    for %%P in (Godot_v4.8-stable_win64.exe godot4.exe godot.exe) do (
        if not defined GODOT_EXE (
            for /f "delims=" %%W in ('where %%P 2^>nul') do (
                if not defined GODOT_EXE set "GODOT_EXE=%%W"
            )
        )
    )
)

if not defined GODOT_EXE (
    echo [ERROR] Godot 4 executable ^(Godot_v4.*_win64.exe^) was not found.
    echo Checked folders:
    echo   1. %PROJECT_DIR%\tools\godot4\
    echo   2. %USERPROFILE%\Documents\tools\godot4\
    echo   3. C:\Users\Administrator\Documents\tools\godot4\
    echo   4. System PATH
    echo.
    echo Please download Godot 4.8 Standard ^(Windows 64-bit^) from:
    echo   https://godotengine.org/download/windows/
    echo and place Godot_v4.8-stable_win64.exe into tools\godot4\ under this folder.
    pause
    exit /b 1
)

echo Starting Shadow Valley ^(Godot 4^) using: "%GODOT_EXE%"
start "" "%GODOT_EXE%" --path "%PROJECT_DIR%" --resolution 1280x720
exit /b 0
