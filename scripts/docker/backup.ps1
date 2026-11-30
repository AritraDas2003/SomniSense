<#
.SYNOPSIS
    Creates and verifies a non-destructive PostgreSQL custom-format (.dump) backup.
.DESCRIPTION
    Verifies Docker Engine and somnisense-postgres-1 health/readiness, writes a timestamped
    PostgreSQL custom-format archive under backups/ (git-ignored) without stopping running
    containers, verifies the resulting host archive via `pg_restore --list`, never prints
    secrets, never overwrites existing files, and never deletes old backups.
#>
[CmdletBinding()]
param(
    [string]$OutputDir = ''
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

if (-not (Test-Path $envFile)) {
    throw "Missing .env.docker at $envFile. Run scripts/docker/setup.ps1 or restore your environment file first."
}

$backupDir = if ($OutputDir) { $OutputDir } else { Join-Path $repoRoot 'backups' }
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

$cfg = @{}
foreach ($line in Get-Content $envFile) {
    $t = $line.Trim()
    if (-not $t -or $t.StartsWith('#')) { continue }
    $parts = $t -split '=', 2
    if ($parts.Count -eq 2) { $cfg[$parts[0].Trim()] = $parts[1].Trim() }
}

$pgUser = if ($cfg['POSTGRES_USER']) { $cfg['POSTGRES_USER'] } else { 'postgres' }
$pgDb = if ($cfg['POSTGRES_DB']) { $cfg['POSTGRES_DB'] } else { 'somnisense_db' }

& docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Docker Engine is unreachable." }

$pgCid = (& docker compose -f $composeFile --env-file $envFile ps -q postgres 2>$null | Out-String).Trim()
if (-not $pgCid) { throw "PostgreSQL container is not running. Start the stack before backing up." }

$pgHealth = (& docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $pgCid).Trim()
if ($pgHealth -ne 'healthy') { throw "PostgreSQL container is not healthy (status=$pgHealth)." }

& docker compose -f $composeFile --env-file $envFile exec -T postgres pg_isready -U $pgUser -d $pgDb 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw "PostgreSQL is not accepting connections via pg_isready." }

$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$backupFile = Join-Path $backupDir ("${pgDb}_${stamp}.dump")
if (Test-Path $backupFile) {
    throw "Refusing to overwrite existing backup file: $backupFile"
}

Write-Host "[backup] Creating PostgreSQL custom-format backup for database '$pgDb'..." -ForegroundColor Cyan

# Stream exact binary pg_dump bytes through .NET Process BaseStream (avoids PowerShell text-encoding corruption)
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = 'docker'
$psi.Arguments = "compose -f `"$composeFile`" --env-file `"$envFile`" exec -T postgres pg_dump -U `"$pgUser`" -d `"$pgDb`" -Fc"
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true

$proc = [System.Diagnostics.Process]::Start($psi)
$fs = $null
try {
    $fs = [System.IO.File]::Open($backupFile, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
    $proc.StandardOutput.BaseStream.CopyTo($fs)
} finally {
    if ($fs) { $fs.Dispose() }
}
$errText = $proc.StandardError.ReadToEnd()
$proc.WaitForExit()
if ($proc.ExitCode -ne 0) {
    if (Test-Path $backupFile) { Remove-Item -Force -ErrorAction SilentlyContinue $backupFile }
    throw "pg_dump failed (exit=$($proc.ExitCode)): $errText"
}

$fileInfo = Get-Item $backupFile
if ($fileInfo.Length -le 0) {
    Remove-Item -Force -ErrorAction SilentlyContinue $backupFile
    throw "Backup file is empty: $backupFile"
}

# Verify archive integrity by streaming host file back through pg_restore --list
$vPsi = New-Object System.Diagnostics.ProcessStartInfo
$vPsi.FileName = 'docker'
$vPsi.Arguments = "compose -f `"$composeFile`" --env-file `"$envFile`" exec -T postgres pg_restore --list"
$vPsi.UseShellExecute = $false
$vPsi.RedirectStandardInput = $true
$vPsi.RedirectStandardOutput = $true
$vPsi.RedirectStandardError = $true
$vPsi.CreateNoWindow = $true

$vProc = [System.Diagnostics.Process]::Start($vPsi)
$inFs = $null
try {
    $inFs = [System.IO.File]::OpenRead($backupFile)
    $inFs.CopyTo($vProc.StandardInput.BaseStream)
    $vProc.StandardInput.Close()
} finally {
    if ($inFs) { $inFs.Dispose() }
}
$tocOut = $vProc.StandardOutput.ReadToEnd()
$vErr = $vProc.StandardError.ReadToEnd()
$vProc.WaitForExit()
if ($vProc.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($tocOut)) {
    throw "pg_restore --list verification failed (exit=$($vProc.ExitCode)): $vErr"
}

$tocItems = ($tocOut -split "`n" | Where-Object { $_ -and -not $_.StartsWith(';') }).Count
Write-Host "[backup] Verified archive successfully:" -ForegroundColor Green
Write-Host "  File:      $backupFile"
Write-Host "  Size:      $($fileInfo.Length) bytes"
Write-Host "  Timestamp: $($fileInfo.LastWriteTime.ToString('o'))"
Write-Host "  TOC Items: $tocItems"
