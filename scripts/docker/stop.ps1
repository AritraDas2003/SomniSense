<#
.SYNOPSIS
    Stops SOMNISENSE containers cleanly while preserving the PostgreSQL database volume.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

if (Test-Path $envFile) {
    & docker compose -f $composeFile --env-file $envFile down
} else {
    & docker compose -f $composeFile down
}
if ($LASTEXITCODE -ne 0) {
    throw "docker compose down failed with exit code $LASTEXITCODE"
}

Write-Host "[stop] Containers stopped. Persistent database volume was preserved (never uses '-v')." -ForegroundColor Green
