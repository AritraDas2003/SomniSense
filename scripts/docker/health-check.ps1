<#
.SYNOPSIS
    Verifies that all 5 SOMNISENSE services are healthy and public Nginx/API endpoints respond.
#>
[CmdletBinding()]
param(
    [int]$TimeoutSeconds = 120
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

$services = @('postgres', 'ai-service', 'simulator-worker', 'backend', 'frontend')
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)

while ((Get-Date) -lt $deadline) {
    $allHealthy = $true
    foreach ($svc in $services) {
        $cid = (& docker compose -f $composeFile --env-file $envFile ps -q $svc 2>$null | Out-String).Trim()
        if (-not $cid) { $allHealthy = $false; break }
        $health = (& docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $cid 2>$null | Out-String).Trim()
        if ($health -ne 'healthy') { $allHealthy = $false; break }
    }
    if ($allHealthy) { break }
    Start-Sleep -Seconds 2
}

foreach ($svc in $services) {
    $cid = (& docker compose -f $composeFile --env-file $envFile ps -q $svc 2>$null | Out-String).Trim()
    if (-not $cid) { throw "Service '$svc' container not running." }
    $health = (& docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $cid).Trim()
    if ($health -ne 'healthy') { throw "Service '$svc' did not become healthy (state=$health)." }
    Write-Host "[health] $svc => $health" -ForegroundColor Green
}

$appPort = 8088
if (Test-Path $envFile) {
    $portLine = Get-Content $envFile | Where-Object { $_ -match '^APP_PORT=' } | Select-Object -First 1
    if ($portLine) { $appPort = [int](($portLine -split '=', 2)[1].Trim()) }
}

$feResp = Invoke-WebRequest -Uri "http://localhost:$appPort/healthz" -UseBasicParsing -TimeoutSec 5
if ($feResp.StatusCode -ne 200) { throw "Frontend /healthz returned $($feResp.StatusCode)" }

$apiResp = Invoke-RestMethod -Uri "http://localhost:$appPort/api/v1/health" -TimeoutSec 5
if ($apiResp.status -ne 'UP') { throw "Backend /api/v1/health via Nginx did not return UP" }

Write-Host "[health] Public endpoints verified: /healthz (200) and /api/v1/health (UP)." -ForegroundColor Green
