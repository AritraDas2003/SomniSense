<#
.SYNOPSIS
    Displays SOMNISENSE Docker Compose container statuses and health states.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

if (Test-Path $envFile) {
    & docker compose -f $composeFile --env-file $envFile ps -a
} else {
    & docker compose -f $composeFile ps -a
}
