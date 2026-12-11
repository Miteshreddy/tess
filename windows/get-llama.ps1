# Downloads the official llama.cpp build for Windows into data\engine (no admin needed).
# NVIDIA card (GTX 1650 etc.) -> CUDA build, else Vulkan build (AMD/Intel GPUs), else CPU build.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$root = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $root 'data\engine'
if (Test-Path (Join-Path $dest 'llama-server.exe')) { Write-Host 'llama.cpp is already installed.'; exit 0 }
New-Item -ItemType Directory -Force $dest | Out-Null
$rel = Invoke-RestMethod -UseBasicParsing -Headers @{ 'User-Agent' = 'tess' } 'https://api.github.com/repos/ggml-org/llama.cpp/releases/latest'
$names = $rel.assets | ForEach-Object { $_.name }
$nvidia = $false
try { if (Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'NVIDIA' }) { $nvidia = $true } } catch {}
$want = @()
if ($nvidia) {
  $main = $names | Where-Object { $_ -match '^llama-.*-bin-win-cuda-12.*-x64\.zip$' } | Select-Object -First 1
  $rt   = $names | Where-Object { $_ -match '^cudart-llama-bin-win-cuda-12.*-x64\.zip$' } | Select-Object -First 1
  if ($main) { $want = @($main) + @($rt | Where-Object { $_ }) }
}
if (-not $want) { $v = $names | Where-Object { $_ -match '^llama-.*-bin-win-vulkan-x64\.zip$' } | Select-Object -First 1; if ($v) { $want = @($v) } }
if (-not $want) { $c = $names | Where-Object { $_ -match '^llama-.*-bin-win-cpu-x64\.zip$' } | Select-Object -First 1; if ($c) { $want = @($c) } }
if (-not $want) { throw 'No Windows build found in the latest llama.cpp release.' }
foreach ($n in $want) {
  $url = ($rel.assets | Where-Object { $_.name -eq $n }).browser_download_url
  Write-Host "Downloading $n ..."
  $zip = Join-Path $env:TEMP $n
  Invoke-WebRequest -UseBasicParsing $url -OutFile $zip
  $tmp = Join-Path $env:TEMP ('tt-llama-' + [guid]::NewGuid())
  Expand-Archive -Force $zip $tmp
  Get-ChildItem $tmp -Recurse -File | ForEach-Object { Copy-Item -Force $_.FullName $dest }
  Remove-Item -Recurse -Force $tmp, $zip
}
if (-not (Test-Path (Join-Path $dest 'llama-server.exe'))) { throw 'llama-server.exe missing after download.' }
Write-Host ('llama.cpp installed (' + ($(if ($nvidia) { 'NVIDIA GPU' } else { 'no NVIDIA GPU' })) + ').')
