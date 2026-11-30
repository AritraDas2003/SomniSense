<#
.SYNOPSIS
    Isolated Phase 4.1 Complete Backend JUnit + PostgreSQL Integration Test Runner.
.DESCRIPTION
    Initializes an isolated ephemeral PostgreSQL 19 cluster under %TEMP% on a loopback random port,
    creates somnisense_test_db (leaving host postgresql-x64-19 and PEMHTTPD-x64 strictly untouched),
    executes the complete Spring Boot Maven test suite, aggregates Surefire XML totals into
    docs/qa/evidence/phase4_1/backend_surefire_summary.json, and guarantees full cleanup in finally.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$backendDir = Join-Path $repoRoot 'backend'
$evidenceDir = Join-Path $repoRoot 'docs\qa\evidence\phase4_1'
New-Item -ItemType Directory -Force -Path $evidenceDir | Out-Null

function New-RandomSecret([int]$Length = 20) {
    $bytes = New-Object byte[] ($Length)
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

function Find-PgBin([string]$ExeName) {
    $cmd = Get-Command $ExeName -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $fallback = Get-ChildItem -Path "C:\Program Files\PostgreSQL\*\bin\$ExeName" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1
    if ($fallback) { return $fallback.FullName }
    throw "Required PostgreSQL utility '$ExeName' not found."
}

$runId = [System.Diagnostics.Process]::GetCurrentProcess().Id
$pgDir = Join-Path $env:TEMP ("somni_pg_phase41_be_" + $runId)
$logDir = Join-Path $env:TEMP ("somni_logs_phase41_be_" + $runId)
$pwFile = Join-Path $env:TEMP ("somni_pw_phase41_be_" + $runId + ".txt")
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$dbPort = $listener.LocalEndpoint.Port
$listener.Stop()

$dbPass = 'p41_be_' + (New-RandomSecret 16)
[System.IO.File]::WriteAllText($pwFile, $dbPass)

$pgProc = $null
$prevTestDbUrl = $env:TEST_DB_URL
$prevDbUser = $env:DB_USERNAME
$prevDbPass = $env:DB_PASSWORD

try {
    $initdb = Find-PgBin 'initdb.exe'
    $postgres = Find-PgBin 'postgres.exe'
    $pgIsReady = Find-PgBin 'pg_isready.exe'
    $createdb = Find-PgBin 'createdb.exe'

    Write-Host "[Phase4.1-BE] Initializing ephemeral PostgreSQL cluster under %TEMP% on 127.0.0.1:$dbPort..." -ForegroundColor Cyan
    $initProc = Start-Process -FilePath $initdb -ArgumentList "-D `"$pgDir`" -U postgres -A scram-sha-256 `"--pwfile=$pwFile`" -E UTF8 --locale=C" -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir "initdb.out") -RedirectStandardError (Join-Path $logDir "initdb.err")
    if ($initProc.ExitCode -ne 0) { throw "initdb failed with exit code $($initProc.ExitCode)" }

    $pgProc = Start-Process -FilePath $postgres -ArgumentList "-D `"$pgDir`" -p $dbPort -k `"$pgDir`" -h 127.0.0.1" -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir "pg_out.log") -RedirectStandardError (Join-Path $logDir "pg_err.log")
    for ($i = 0; $i -lt 50; $i++) {
        & $pgIsReady -h 127.0.0.1 -p $dbPort -U postgres 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Milliseconds 300
    }
    if ($LASTEXITCODE -ne 0) { throw "Ephemeral PostgreSQL failed readiness probe." }

    $env:PGPASSWORD = $dbPass
    & $createdb -h 127.0.0.1 -p $dbPort -U postgres somnisense_test_db
    if ($LASTEXITCODE -ne 0) { throw "createdb somnisense_test_db failed." }
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue

    $env:TEST_DB_URL = "jdbc:postgresql://127.0.0.1:$dbPort/somnisense_test_db"
    $env:DB_USERNAME = "postgres"
    $env:DB_PASSWORD = $dbPass

    Push-Location $backendDir
    try {
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        & .\mvnw.cmd test -B
        $mvnExit = $LASTEXITCODE
        $sw.Stop()
    } finally {
        Pop-Location
    }

    # Parse Surefire XML totals objectively
    $xmlFiles = Get-ChildItem -Path (Join-Path $backendDir 'target\surefire-reports') -Filter 'TEST-*.xml' -ErrorAction SilentlyContinue | Sort-Object Name
    $suites = @()
    [int]$totalTests = 0; [int]$totalFailures = 0; [int]$totalErrors = 0; [int]$totalSkipped = 0
    foreach ($xf in $xmlFiles) {
        [xml]$doc = Get-Content -Path $xf.FullName -Raw
        $ts = $doc.testsuite
        $t = [int]$ts.tests; $f = [int]$ts.failures; $e = [int]$ts.errors; $s = [int]$ts.skipped
        $totalTests += $t; $totalFailures += $f; $totalErrors += $e; $totalSkipped += $s
        $suites += [pscustomobject]@{
            suite    = [string]$ts.name
            tests    = $t
            failures = $f
            errors   = $e
            skipped  = $s
            timeSec  = [double]$ts.time
        }
    }

    $passed = $totalTests - $totalFailures - $totalErrors - $totalSkipped
    $summary = [pscustomobject]@{
        exitCode     = $mvnExit
        durationSec  = [math]::Round($sw.Elapsed.TotalSeconds, 3)
        isolatedPort = $dbPort
        suiteCount   = $suites.Count
        totalTests   = $totalTests
        passed       = $passed
        failed       = ($totalFailures + $totalErrors)
        failures     = $totalFailures
        errors       = $totalErrors
        skipped      = $totalSkipped
        suites       = $suites
    }
    $summaryPath = Join-Path $evidenceDir 'backend_surefire_summary.json'
    $summary | ConvertTo-Json -Depth 6 | Set-Content -Path $summaryPath -Encoding UTF8

    Write-Host "[Phase4.1-BE] Exit=$mvnExit Total=$totalTests Passed=$passed Failed=$($totalFailures + $totalErrors) Skipped=$totalSkipped Duration=$([math]::Round($sw.Elapsed.TotalSeconds,2))s" -ForegroundColor Green
    exit $mvnExit
}
finally {
    $env:TEST_DB_URL = $prevTestDbUrl
    $env:DB_USERNAME = $prevDbUser
    $env:DB_PASSWORD = $prevDbPass
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    if ($pgProc -and -not $pgProc.HasExited) {
        & taskkill.exe /PID $pgProc.Id /T /F 2>$null | Out-Null
    }
    Start-Sleep -Milliseconds 600
    Remove-Item -Recurse -Force $pgDir, $logDir -ErrorAction SilentlyContinue
    Remove-Item -Force $pwFile -ErrorAction SilentlyContinue
}
