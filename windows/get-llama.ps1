# Downloads the official llama.cpp build for Windows into data\engine (no admin needed).
# NVIDIA card (GTX 1650 etc.) -> CUDA build, else Vulkan build (AMD/Intel GPUs), else CPU build.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
$root = Split-Path -Parent $PSScriptRoot
$dest = Join-Path $root 'data\engine'
if (Test-Path (Join-Path $dest 'llama-server.exe')) { Write-Host 'llama.cpp is already installed.'; exit 0 }
New-Item -ItemType Directory -Force $dest | Out-Null
$nvidia = $false
try { if (Get-CimInstance Win32_VideoController | Where-Object { $_.Name -match 'NVIDIA' }) { $nvidia = $true } } catch {}
# look through the newest releases (the very latest one is sometimes still uploading its files)
$rels = @()
try { $rels = Invoke-RestMethod -UseBasicParsing -Headers @{ 'User-Agent' = 'tess' } 'https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10' } catch { Write-Host ('GitHub list failed: ' + $_.Exception.Message) }
$pick = $null
$patterns = @()
if ($nvidia) { $patterns += ,@('-bin-win-cuda-12\.\d+-x64\.zip$', '^cudart-llama-bin-win-cuda-12\.\d+-x64\.zip$') }
$patterns += ,@('-bin-win-vulkan-x64\.zip$', $null)
$patterns += ,@('-bin-win-cpu-x64\.zip$', $null)
foreach ($pat in $patterns) {
  foreach ($r in $rels) {
    $m = $r.assets | Where-Object { $_.name -match $pat[0] -and $_.name -notmatch '^cudart' } | Select-Object -First 1
    if (-not $m) { continue }
    $list = @($m)
    if ($pat[1]) { $c = $r.assets | Where-Object { $_.name -match $pat[1] } | Select-Object -First 1; if (-not $c) { continue }; $list += $c }
    $pick = $list; break
  }
  if ($pick) { break }
}
if ($pick) {
  foreach ($a in $pick) {
    Write-Host ('Downloading ' + $a.name + ' (' + [math]::Round($a.size / 1MB) + ' MB) ...')
    $zip = Join-Path $env:TEMP $a.name
    Invoke-WebRequest -UseBasicParsing $a.browser_download_url -OutFile $zip
    $tmp = Join-Path $env:TEMP ('tt-llama-' + [guid]::NewGuid())
    Expand-Archive -Force $zip $tmp
    Get-ChildItem $tmp -Recurse -File | ForEach-Object { Copy-Item -Force $_.FullName $dest }
    Remove-Item -Recurse -Force $tmp, $zip
  }
}
# fallback: Windows package manager
if (-not (Test-Path (Join-Path $dest 'llama-server.exe'))) {
  $w = Get-Command winget -ErrorAction SilentlyContinue
  if ($w) {
    Write-Host 'Trying winget install ggml.llamacpp ...'
    winget install -e --id ggml.llamacpp --accept-source-agreements --accept-package-agreements --silent | Out-Host
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
    $exe = Get-Command llama-server -ErrorAction SilentlyContinue
    if (-not $exe) { $exe = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet" -Recurse -Filter llama-server.exe -ErrorAction SilentlyContinue | Select-Object -First 1 }
    if ($exe) { $dir = Split-Path -Parent ($(if ($exe.Source) { $exe.Source } else { $exe.FullName })); Get-ChildItem $dir -File | ForEach-Object { Copy-Item -Force $_.FullName $dest } }
  }
}
if (-not (Test-Path (Join-Path $dest 'llama-server.exe'))) { throw 'Could not get llama.cpp. Check the internet connection and try again.' }
Write-Host ('llama.cpp installed in ' + $dest + $(if ($nvidia) { ' (NVIDIA GPU found)' } else { '' }))
