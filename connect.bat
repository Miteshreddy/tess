@echo off
setlocal

:: ============================================================
:: connect.bat — run this ONCE on the HOST PC (the one running
:: start.ps1 / server.js), not on the other office PCs.
:: They don't need this file at all — they just open a browser
:: to http://<host-ip>:8000.
:: ============================================================

:: SET YOUR PORT HERE (must match PORT in start.ps1 / server.js)
set PORT=8000

echo Checking for existing rule...
powershell -NoProfile -Command "Get-NetFirewallRule -DisplayName 'OfficeLLMChat_%PORT%' -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue" 2>nul

echo Trying to add firewall rule automatically...
powershell -NoProfile -Command "New-NetFirewallRule -DisplayName 'OfficeLLMChat_%PORT%' -Direction Inbound -LocalPort %PORT% -Protocol TCP -Action Allow -Profile Any" >nul 2>nul

if %errorlevel% equ 0 (
    echo.
    echo [SUCCESS] Inbound rule for port %PORT% added.
    echo Other PCs on this WiFi can now reach http://THIS-PC-IP:%PORT%
    echo Find this PC's IP with: ipconfig
) else (
    echo.
    echo [ADMIN REQUIRED] Could not add the rule automatically ^(this account
    echo isn't a local admin on this PC^). Opening Windows Firewall settings
    echo so you — or whoever has the admin password on this PC — can allow it:
    echo   1. Click "Allow another app..." or "Advanced settings"
    echo   2. Add an Inbound Rule for TCP port %PORT%, Action = Allow
    start wf.msc
)

echo.
pause
