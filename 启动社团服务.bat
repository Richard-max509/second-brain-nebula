@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [Nebula] Node.js not found.
  echo [Nebula] Please install Node.js 22.5+ from https://nodejs.org/
  echo [Nebula] Or use "启动星云.bat" for the local-only mode.
  pause
  exit /b 1
)
echo [Nebula] Starting self-hosted server...
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process 'http://127.0.0.1:8787/'"
node server\server.mjs
pause
