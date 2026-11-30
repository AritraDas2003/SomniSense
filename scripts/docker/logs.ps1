<#
.SYNOPSIS
    Tails SOMNISENSE Docker Compose logs (optionally filtered to a single service).
#>
[CmdletBinding()]
param(
    [string]$Service = '',
    [int]$Tail = 150,
    [switch]$Follow
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

$cmdArgs = @('compose', '-f', $composeFile)
if (Test-Path $envFile) { $cmdArgs += @('--env-file', $envFile) }
$cmdArgs += @('logs', "--tail=$Tail")
if ($Follow) { $cmdArgs += '-f' }
if ($Service) { $cmdArgs += $Service }

& docker @cmdArgs
