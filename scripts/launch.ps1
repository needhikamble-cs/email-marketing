# Launcher for the Envirocare email campaign app.
#
# Invoked by "Start Email App.cmd" in the project root. Handles the three things
# that otherwise need a developer: installing components on first run, rebuilding
# only when the code has actually changed, and opening the browser once the
# server is genuinely ready rather than immediately.

$ErrorActionPreference = 'Stop'
Set-Location -Path (Split-Path -Parent $PSScriptRoot)

$port = 3000
$url = "http://localhost:$port"

function Write-Step($text) { Write-Host "`n  $text" -ForegroundColor Cyan }
function Write-Ok($text)   { Write-Host "  $text" -ForegroundColor Green }
function Write-Warn($text) { Write-Host "  $text" -ForegroundColor Yellow }

Write-Host ""
Write-Host "  Envirocare - Email Campaigns" -ForegroundColor White
Write-Host "  ============================" -ForegroundColor DarkGray

# --- Is it already running? --------------------------------------------------
$existing = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq $port }

if ($existing) {
    Write-Ok "The app is already running."
    Write-Host "  Opening $url" -ForegroundColor DarkGray
    Start-Process $url
    Write-Host ""
    Write-Warn "This window can be closed. The app is running in another window."
    Start-Sleep -Seconds 4
    exit 0
}

# --- First run: install components -------------------------------------------
if (-not (Test-Path 'node_modules')) {
    Write-Step "First run - installing components. This takes a few minutes..."
    npm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw "Could not install components." }
}

# --- Rebuild only when the code has changed ----------------------------------
$buildId = '.next\BUILD_ID'
$needsBuild = $true

if (Test-Path $buildId) {
    $builtAt = (Get-Item $buildId).LastWriteTime
    $sourceFiles = @()
    if (Test-Path 'src') { $sourceFiles += Get-ChildItem -Recurse -File 'src' }
    foreach ($f in @('package.json', 'next.config.ts', '.env.local')) {
        if (Test-Path $f) { $sourceFiles += Get-Item $f }
    }
    $newest = ($sourceFiles | Measure-Object -Property LastWriteTime -Maximum).Maximum
    $needsBuild = ($null -eq $newest) -or ($newest -gt $builtAt)
}

if ($needsBuild) {
    Write-Step "Preparing the app. This takes about half a minute..."
    npm run build
    if ($LASTEXITCODE -ne 0) {
        Write-Host ""
        Write-Warn "The app could not be prepared. The messages above explain why."
        Write-Host "  Send a screenshot of this window if you need help." -ForegroundColor DarkGray
        Read-Host "`n  Press Enter to close"
        exit 1
    }
} else {
    Write-Ok "Already up to date - starting straight away."
}

# --- Open the browser once the server actually answers -----------------------
# A plain Start-Process fires before Next is listening, which is exactly the
# "localhost refused to connect" page this launcher exists to prevent.
$opener = Start-Job -ScriptBlock {
    param($u, $p)
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 500
        $listening = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
            Where-Object { $_.LocalPort -eq $p }
        if ($listening) { Start-Process $u; return }
    }
} -ArgumentList $url, $port

Write-Step "Starting the app at $url"
Write-Host ""
Write-Host "  ------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "   KEEP THIS WINDOW OPEN while you are using the app." -ForegroundColor Yellow
Write-Host "   Closing it stops the app." -ForegroundColor Yellow
Write-Host "  ------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host ""

try {
    npm start
} finally {
    Remove-Job -Job $opener -Force -ErrorAction SilentlyContinue
}
