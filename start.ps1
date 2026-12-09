# start.ps1  — launch the office LLM chat server on this host.
# Usage:  right-click > Run with PowerShell   (or:  powershell -File start.ps1)

param(
  [int]$Port = 8000,
  [string]$OllamaHost = "http://127.0.0.1:11434"
)

$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

$env:PORT = "$Port"
$env:OLLAMA_HOST = $OllamaHost

# Make sure Ollama is running (offline local models). Harmless if already up.
if (Get-Command ollama -ErrorAction SilentlyContinue) {
  $up = $false
  try { Invoke-WebRequest "$OllamaHost/api/tags" -TimeoutSec 2 -UseBasicParsing | Out-Null; $up = $true } catch {}
  if (-not $up) {
    Write-Host "Starting Ollama service..." -ForegroundColor Cyan
    Start-Process -WindowStyle Hidden ollama -ArgumentList "serve"
    Start-Sleep -Seconds 3
  }
} else {
  Write-Host "Ollama not found on PATH — offline local models will be unavailable until it's installed." -ForegroundColor Yellow
}

# Show the LAN addresses people will type in their browsers
Write-Host "`nReachable at:" -ForegroundColor Green
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } |
  ForEach-Object { Write-Host ("   http://{0}:{1}" -f $_.IPAddress, $Port) -ForegroundColor Green }
Write-Host ""

node server.js
