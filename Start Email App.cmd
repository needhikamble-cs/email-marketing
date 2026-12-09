@echo off
rem Double-click this file to start the Envirocare email campaign app.
rem It installs anything missing, rebuilds only when the code has changed,
rem and opens your browser once the app is actually ready.

title Envirocare - Email Campaigns
cd /d "%~dp0"

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1"

echo.
echo   The app has stopped.
pause
