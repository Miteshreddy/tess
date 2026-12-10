@echo off
setlocal EnableExtensions
title Todays Titans - local server
cd /d "%~dp0"

echo.
echo  ===============================================
echo    Tessellator portal  -  starting on port 8000
echo  ===============================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js is not installed. It is free and needed once.
  where winget >nul 2>nul
  if not errorlevel 1 (
    echo  Installing Node.js LTS with winget ...
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
    echo.
    echo  Node.js was installed. Close this window and double-click start.bat again.
    pause
    exit /b 0
  )
  echo  Opening the Node.js download page. Install the LTS version, then run start.bat again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)

if not exist "node_modules\express" (
  echo  First run: installing components ^(needs internet, about a minute^) ...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo  Install failed. Check your internet connection and run start.bat again.
    pause
    exit /b 1
  )
)

if not defined PORT set PORT=8000

REM free port 8000 if an older copy of this server is still running
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%PORT% .*LISTENING"') do (
  echo  Port %PORT% is busy - closing the old server ^(PID %%p^) ...
  taskkill /f /pid %%p >nul 2>nul
)

REM let other phones / laptops on the same network reach the site (one-time Windows Firewall rule)
netsh advfirewall firewall show rule name=Todays-Titans-%PORT% >nul 2>nul
if errorlevel 1 (
  echo  Allowing other devices on your Wi-Fi/LAN to open the site ^(Windows asks once - click Yes^) ...
  powershell -NoProfile -Command "try { Start-Process netsh -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList 'advfirewall','firewall','add','rule','name=Todays-Titans-%PORT%','dir=in','action=allow','protocol=TCP','localport=%PORT%' } catch {}" >nul 2>nul
)
echo  Opening http://localhost:%PORT%/ in your browser ...
start "" "http://localhost:%PORT%/"
echo.
echo  Keep this window open while you use the site. Close it ^(or press Ctrl+C^) to stop.
echo.
node server.js
echo.
echo  The server stopped.
pause
