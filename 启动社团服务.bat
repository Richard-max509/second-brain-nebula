@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [Nebula] Node.js not found.
  echo [Nebula] Please install Node.js 22.5+ from https://nodejs.org/
  pause
  exit /b 1
)
echo [Nebula] Starting self-hosted server...
start "" /b powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "%~dp0server\open.ps1"
node server\server.mjs
pause