# allow-firewall.ps1
# Opens an INBOUND "allow" rule on THIS host so other PCs/phones on the same
# WiFi can reach the chat server. Run this ONCE, on the host machine only.
# Right-click > "Run with PowerShell" as Administrator (needs admin on the host).
#
# You do NOT need to run anything on the other 100 PCs — they only open a
# browser, and outbound browser traffic is already allowed by Windows Defender.

param([int]$Port = 8000)

$ErrorActionPreference = "Stop"
$ruleName = "OfficeLLMChat_$Port"

# Must be admin to change the firewall
$isAdmin = ([Security.Principal.WindowsPrincipal] `
  [Security.Principal.WindowsIdentity]::GetCurrent()
).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
  Write-Host "This must run as Administrator. Re-launching elevated..." -ForegroundColor Yellow
  Start-Process powershell "-ExecutionPolicy Bypass -File `"$PSCommandPath`" -Port $Port" -Verb RunAs
  exit
}

# Remove any old copy, then add a fresh inbound TCP allow rule for the port
Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow `
  -Protocol TCP -LocalPort $Port -Profile Any | Out-Null

Write-Host "Firewall: inbound TCP port $Port is now allowed on this host." -ForegroundColor Green
Write-Host "Other devices can now reach http://<this-PC-LAN-IP>:$Port" -ForegroundColor Green
