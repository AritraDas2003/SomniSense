<#
.SYNOPSIS
    Builds and starts the complete five-service SOMNISENSE Docker Compose stack.
#>
[CmdletBinding()]
param(
    [switch]$NoBuild,
    [int]$HealthTimeoutSeconds = 180
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

& (Join-Path $PSScriptRoot 'setup.ps1')

$envLines = Get-Content $envFile | Where-Object { $_ -match '^[A-Z0-9_]+=' }
$cfg = @{}
foreach ($l in $envLines) { $p = $l -split '=', 2; $cfg[$p[0].Trim()] = $p[1].Trim() }
$bindAddr = if ($cfg['APP_BIND_ADDRESS']) { $cfg['APP_BIND_ADDRESS'] } else { '127.0.0.1' }
$appPort = [int]($(if ($cfg['APP_PORT']) { $cfg['APP_PORT'] } else { 8088 }))

$runningFrontend = (& docker compose -f $composeFile --env-file $envFile ps -q frontend 2>$null | Out-String).Trim()
if (-not $runningFrontend) {
    $inUse = Get-NetTCPConnection -LocalPort $appPort -State Listen -ErrorAction SilentlyContinue
    if ($inUse) {
        throw "Host port $appPort is already in use (PID $((($inUse | Select-Object -First 1).OwningProcess))). Configure APP_PORT in .env.docker."
    }
}

$upArgs = @('compose', '-f', $composeFile, '--env-file', $envFile, 'up', '-d')
if (-not $NoBuild) { $upArgs += '--build' }

Write-Host "[start] Launching SOMNISENSE containers..." -ForegroundColor Cyan
& docker @upArgs
if ($LASTEXITCODE -ne 0) {
    throw "docker compose up failed with exit code $LASTEXITCODE"
}

Write-Host "[start] Waiting up to ${HealthTimeoutSeconds}s for healthy status..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot 'health-check.ps1') -TimeoutSeconds $HealthTimeoutSeconds

Write-Host ""
Write-Host "SOMNISENSE is ready at: http://localhost:$appPort  (bound to ${bindAddr}:${appPort})" -ForegroundColor Green
Write-Host "Useful commands:"
Write-Host "  Status: .\scripts\docker\status.ps1"
Write-Host "  Logs:   .\scripts\docker\logs.ps1 [service]"
Write-Host "  Stop:   .\scripts\docker\stop.ps1"
