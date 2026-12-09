# setup-ollama.ps1 — one-time, run on the HOST WHILE IT STILL HAS INTERNET.
# Downloads US-origin offline models so they work later on the no-internet WiFi.
# After this runs, the models live on disk and need no internet to answer.

$ErrorActionPreference = "Continue"

if (-not (Get-Command ollama -ErrorAction SilentlyContinue)) {
  Write-Host "Install Ollama first from https://ollama.com/download, then re-run this." -ForegroundColor Red
  exit 1
}

Start-Process -WindowStyle Hidden ollama -ArgumentList "serve"
Start-Sleep -Seconds 3

# US-origin, non-Chinese models. Sizes are approximate downloads.
# Pick what fits the host's RAM/disk; the small ones run on almost anything.
$models = @(
  "llama3.2:3b",   # Meta  ~2 GB  (fast, good default)
  "llama3.2:1b",   # Meta  ~1.3 GB (very light)
  "phi3.5",        # Microsoft ~2.2 GB
  "gemma2:2b"      # Google ~1.6 GB
  # "llama3.1:8b"  # Meta  ~4.7 GB (uncomment if the host has >=16 GB RAM)
)

foreach ($m in $models) {
  Write-Host "Pulling $m ..." -ForegroundColor Cyan
  ollama pull $m
}

Write-Host "`nInstalled models:" -ForegroundColor Green
ollama list
