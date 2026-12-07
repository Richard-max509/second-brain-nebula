@echo off
chcp 65001 >nul
cd /d "%~dp0"

set "PORT=8000"
set "URL=http://127.0.0.1:%PORT%/dist/nebula.html"
set "OPEN_BROWSER=1"
if /I "%~1"=="--no-browser" set "OPEN_BROWSER=0"

netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo [Nebula] Port %PORT% is already in use.
  if "%OPEN_BROWSER%"=="1" (
    echo [Nebula] Opening %URL%
    start "" "%URL%"
  )
  exit /b 0
)

where py >nul 2>nul
if not errorlevel 1 (
  set "PY=py -3"
) else (
  set "PY=python"
)

echo [Nebula] Starting local server...
echo [Nebula] URL: %URL%
echo [Nebula] Close this window to stop the server.
echo.

if "%OPEN_BROWSER%"=="1" (
  start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process '%URL%'"
)
%PY% -m http.server %PORT% --bind 127.0.0.1

echo.
echo [Nebula] Server stopped.
pause
