@echo off
setlocal EnableExtensions
title Todays Titans - local server
cd /d "%~dp0"

echo.
echo  ===============================================
echo    Todays Titans  -  starting
echo  ===============================================
echo.

if not defined PORT set PORT=8000
if not defined PORTS set PORTS=%PORT%
set "PORTLIST=%PORTS:,= %"

REM ---- 1. Node.js: use the installed one, our portable copy, or fetch a portable copy (no admin needed)
where node >nul 2>nul
if not errorlevel 1 goto :havenode
if exist "%~dp0.node\node.exe" (
  set "PATH=%~dp0.node;%PATH%"
  goto :havenode
)
echo  Node.js is not installed - downloading a portable copy ^(about 30 MB, one time^) ...
set "ARCH=x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "ARCH=arm64"
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 set "ARCH=x86"
if exist "%TEMP%\tt-node" rmdir /s /q "%TEMP%\tt-node" >nul 2>nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; try { [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12 } catch {}; Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/v22.12.0/node-v22.12.0-win-%ARCH%.zip' -OutFile '%TEMP%\tt-node.zip'; Expand-Archive -Force '%TEMP%\tt-node.zip' '%TEMP%\tt-node'; Move-Item -Force (Get-ChildItem '%TEMP%\tt-node' | Select-Object -First 1).FullName '%~dp0.node'" 
if exist "%~dp0.node\node.exe" (
  set "PATH=%~dp0.node;%PATH%"
  goto :havenode
)
where winget >nul 2>nul
if not errorlevel 1 (
  echo  Download failed - trying winget ...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
  echo.
  echo  Node.js was installed. Close this window and double-click start.bat again.
  pause
  exit /b 0
)
echo.
echo  Could not get Node.js automatically ^(no internet?^). Install the LTS version from
echo  https://nodejs.org/en/download  and double-click start.bat again.
start "" "https://nodejs.org/en/download"
pause
exit /b 1

:havenode
REM ---- 2. components (already shipped inside this folder; only fetched if missing)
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

REM ---- 3. free the ports if an older copy is still running
for %%q in (%PORTLIST%) do (
  for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:":%%q .*LISTENING"') do (
    echo  Port %%q is busy - closing the program using it ^(PID %%p^) ...
    taskkill /f /pid %%p >nul 2>nul
  )
)

REM ---- 4. let other phones / laptops on the network reach every port (one-time Windows Firewall rule, Windows asks once - click Yes)
netsh advfirewall firewall show rule name="Todays-Titans-%PORTS%" >nul 2>nul
if errorlevel 1 (
  echo  Allowing other devices on your network to open the site ...
  powershell -NoProfile -Command "try { Start-Process netsh -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList 'advfirewall','firewall','add','rule','name=Todays-Titans-%PORTS%','dir=in','action=allow','protocol=TCP','localport=%PORTS%','profile=any' } catch {}" >nul 2>nul
)

REM ---- 5. local AI engine (llama.cpp, CUDA build for NVIDIA cards) - one time, about 200-500 MB
if not exist "data\engine\llama-server.exe" (
  echo  Getting the local AI engine ^(llama.cpp^) ...
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\get-llama.ps1"
)

for /f "tokens=1 delims= " %%f in ("%PORTLIST%") do set "FIRST=%%f"
echo  Opening http://localhost:%FIRST%/ in your browser ...
start "" "http://localhost:%FIRST%/"
echo.
echo  Keep this window open while you use the site. Close it ^(or press Ctrl+C^) to stop.
echo  Phones and other computers on the same network can use the address(es) listed below.
echo.
node server.js
echo.
echo  The server stopped.
pause
