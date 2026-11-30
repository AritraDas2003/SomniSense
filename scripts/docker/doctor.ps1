<#
.SYNOPSIS
    Read-only diagnostic summary for the SOMNISENSE Docker deployment.
.DESCRIPTION
    Reports Docker/Compose versions, container health/restart counts, published ports,
    volumes, network, public HTTP health, database readiness & row counts, Git state,
    and .env.docker/backups .gitignore hygiene without exposing secrets or altering state.
#>
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repoRoot '.env.docker'
$composeFile = Join-Path $repoRoot 'compose.yaml'

Write-Host "=== SOMNISENSE DOCKER DIAGNOSTIC SUMMARY (READ-ONLY) ===" -ForegroundColor Cyan

Write-Host "`n--- 1. Docker & Compose Versions ---"
& docker version --format 'Client={{.Client.Version}} Server={{.Server.Version}} OS={{.Server.Os}}/{{.Server.Arch}}'
& docker compose version

Write-Host "`n--- 2. Environment & Ignore Hygiene (No Values Displayed) ---"
$envPresent = Test-Path $envFile
Write-Host ".env.docker present: $envPresent"
& git -C $repoRoot check-ignore -q .env.docker
Write-Host ".env.docker git-ignored: $($LASTEXITCODE -eq 0)"
& git -C $repoRoot check-ignore -q backups/sample.dump
Write-Host "backups/*.dump git-ignored: $($LASTEXITCODE -eq 0)"

Write-Host "`n--- 3. Compose Services & Restart Counts ---"
if ($envPresent) {
    & docker compose -f $composeFile --env-file $envFile ps -a
    foreach ($svc in @('postgres', 'ai-service', 'simulator-worker', 'backend', 'frontend')) {
        $cid = (& docker compose -f $composeFile --env-file $envFile ps -q $svc 2>$null | Out-String).Trim()
        if ($cid) {
            $summary = & docker inspect -f "$($svc): status={{.State.Status}} health={{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}} restarts={{.RestartCount}} ports={{json .NetworkSettings.Ports}}" $cid
            Write-Host "  $summary"
        } else {
            Write-Host "  ${svc}: NOT CREATED"
        }
    }
}

Write-Host "`n--- 4. Network & Persistent Volume ---"
& docker network ls --filter 'name=somnisense' --format 'Network: {{.Name}} ({{.Driver}})'
& docker volume ls --filter 'name=somnisense' --format 'Volume: {{.Name}} ({{.Driver}})'

Write-Host "`n--- 5. Application HTTP Health ---"
$appPort = 8088
if ($envPresent) {
    $portLine = Get-Content $envFile | Where-Object { $_ -match '^APP_PORT=' } | Select-Object -First 1
    if ($portLine) { $appPort = [int](($portLine -split '=', 2)[1].Trim()) }
}
try {
    $fe = Invoke-WebRequest -Uri "http://localhost:$appPort/healthz" -UseBasicParsing -TimeoutSec 4
    Write-Host "Frontend http://localhost:$appPort/healthz => $($fe.StatusCode)"
} catch {
    Write-Host "Frontend http://localhost:$appPort/healthz => UNREACHABLE ($($_.Exception.Message))" -ForegroundColor Yellow
}
try {
    $be = Invoke-RestMethod -Uri "http://localhost:$appPort/api/v1/health" -TimeoutSec 4
    Write-Host "Backend http://localhost:$appPort/api/v1/health => $($be.status)"
} catch {
    Write-Host "Backend http://localhost:$appPort/api/v1/health => UNREACHABLE ($($_.Exception.Message))" -ForegroundColor Yellow
}

Write-Host "`n--- 6. Database Readiness & Record Counts ---"
$pgUser = 'postgres'
$pgDb = 'somnisense_db'
if ($envPresent) {
    foreach ($line in Get-Content $envFile) {
        if ($line -match '^POSTGRES_USER=(.+)$') { $pgUser = $Matches[1].Trim() }
        if ($line -match '^POSTGRES_DB=(.+)$') { $pgDb = $Matches[1].Trim() }
    }
    $pgCid = (& docker compose -f $composeFile --env-file $envFile ps -q postgres 2>$null | Out-String).Trim()
    if ($pgCid) {
        & docker compose -f $composeFile --env-file $envFile exec -T postgres pg_isready -U $pgUser -d $pgDb
        & docker compose -f $composeFile --env-file $envFile exec -T postgres psql -U $pgUser -d $pgDb -c "SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM patients) AS patients, (SELECT count(*) FROM monitoring_sessions) AS sessions, (SELECT count(*) FROM sensor_readings) AS readings, (SELECT count(*) FROM predictions) AS predictions, (SELECT count(*) FROM flyway_schema_history WHERE success = true) AS flyway_ok;"
    }
}

Write-Host "`n--- 7. Repository Git State ---"
Write-Host ("Branch: " + (& git -C $repoRoot branch --show-current))
Write-Host ("HEAD:   " + (& git -C $repoRoot rev-parse HEAD))
Write-Host ("Changed/untracked entries: " + ((& git -C $repoRoot status --short | Measure-Object).Count))
