<#
.SYNOPSIS
    Prepares and validates the local SOMNISENSE Docker environment (.env.docker).
.DESCRIPTION
    Checks Docker CLI/Engine availability, guards any existing SOMNISENSE PostgreSQL volume
    if .env.docker is missing, generates cryptographically random secrets when creating a
    new .env.docker, verifies .gitignore protection, and validates compose.yaml.
#>
[CmdletBinding()]
param(
    [switch]$ForceRegenerate
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$gitignoreFile = Join-Path $repoRoot '.gitignore'
$composeFile = Join-Path $repoRoot 'compose.yaml'

function New-HexSecret([int]$ByteLength = 32) {
    $bytes = New-Object byte[] ($ByteLength)
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return ([System.BitConverter]::ToString($bytes) -replace '-', '').ToLowerInvariant()
}

function New-AdminPassword([int]$Length = 20) {
    $bytes = New-Object byte[] ($Length)
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*'
    return -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

function Read-EnvMap([string]$Path) {
    $map = @{}
    foreach ($line in Get-Content $Path) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith('#')) { continue }
        $parts = $trimmed -split '=', 2
        if ($parts.Count -eq 2) {
            $map[$parts[0].Trim()] = $parts[1].Trim()
        }
    }
    return $map
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    throw "Docker CLI not found in PATH. Install Docker Desktop or Docker Engine with Compose first."
}

& docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "Docker Engine is not running or unreachable. Start Docker Desktop and try again."
}

& docker compose version 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "Docker Compose plugin is not available ('docker compose version' failed)."
}

if (Test-Path $gitignoreFile) {
    $gi = Get-Content $gitignoreFile -Raw
    if ($gi -notmatch '(?m)^\s*\.env\.docker\s*$') {
        throw "Refusing to proceed: .env.docker is not listed in .gitignore."
    }
}

$createdNew = $false
if (-not (Test-Path $envFile) -or $ForceRegenerate) {
    $existingVol = (& docker volume ls -q --filter 'name=somnisense_postgres_data' 2>$null | Out-String).Trim()
    if ($existingVol -and -not $ForceRegenerate) {
        throw (
            "Detected existing PostgreSQL volume '$existingVol' while .env.docker is missing. " +
            "Restore your original .env.docker before starting to avoid database credential mismatch, " +
            "or remove unused volumes manually if starting fresh."
        )
    }

    $dbPass = New-HexSecret 24
    $adminPass = New-AdminPassword 20
    $ingestKey = New-HexSecret 32
    $aiKey = New-HexSecret 32
    $simKey = New-HexSecret 32

    $content = @(
        "# Generated locally by scripts/docker/setup.ps1 on $(Get-Date -Format 'o')"
        "# Keep private and never commit to Git."
        "COMPOSE_PROJECT_NAME=somnisense"
        "APP_BIND_ADDRESS=127.0.0.1"
        "APP_PORT=8088"
        "POSTGRES_DB=somnisense_db"
        "POSTGRES_USER=postgres"
        "POSTGRES_PASSWORD=$dbPass"
        "SOMNISENSE_ADMIN_USERNAME=admin"
        "SOMNISENSE_ADMIN_EMAIL=admin@somnisense.local"
        "SOMNISENSE_ADMIN_PASSWORD=$adminPass"
        "CORS_ALLOWED_ORIGINS=http://localhost:8088,http://127.0.0.1:8088,http://localhost:5173,http://127.0.0.1:5173"
        "INGESTION_API_KEY=$ingestKey"
        "AI_SERVICE_API_KEY=$aiKey"
        "SIM_WORKER_INTERNAL_KEY=$simKey"
    ) -join "`n"

    [System.IO.File]::WriteAllText($envFile, $content + "`n", (New-Object System.Text.UTF8Encoding($false)))
    $createdNew = $true
}

$cfg = Read-EnvMap $envFile
$requiredKeys = @(
    'POSTGRES_DB', 'POSTGRES_USER', 'POSTGRES_PASSWORD',
    'SOMNISENSE_ADMIN_USERNAME', 'SOMNISENSE_ADMIN_EMAIL', 'SOMNISENSE_ADMIN_PASSWORD',
    'INGESTION_API_KEY', 'AI_SERVICE_API_KEY', 'SIM_WORKER_INTERNAL_KEY'
)
foreach ($k in $requiredKeys) {
    if (-not $cfg.ContainsKey($k) -or [string]::IsNullOrWhiteSpace($cfg[$k])) {
        throw "Missing required key '$k' in .env.docker."
    }
}
foreach ($keyName in @('INGESTION_API_KEY', 'AI_SERVICE_API_KEY', 'SIM_WORKER_INTERNAL_KEY')) {
    if ($cfg[$keyName].Length -lt 32) {
        throw "Key '$keyName' in .env.docker must be at least 32 characters."
    }
}

& docker compose -f $composeFile --env-file $envFile config --quiet
if ($LASTEXITCODE -ne 0) {
    throw "Docker Compose configuration validation failed."
}

Write-Host "[setup] .env.docker and compose.yaml validated successfully." -ForegroundColor Green
if ($createdNew) {
    $appPort = if ($cfg.ContainsKey('APP_PORT')) { $cfg['APP_PORT'] } else { '8088' }
    Write-Host ""
    Write-Host "Initial SOMNISENSE administrator credentials (printed once):" -ForegroundColor Yellow
    Write-Host "  URL:      http://localhost:$appPort"
    Write-Host "  Username: $($cfg['SOMNISENSE_ADMIN_USERNAME'])"
    Write-Host "  Password: $($cfg['SOMNISENSE_ADMIN_PASSWORD'])"
    Write-Host "  Note: Bootstrap applies only while the database users table is empty."
}
