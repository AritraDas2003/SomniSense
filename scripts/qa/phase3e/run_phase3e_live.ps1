<#
.SYNOPSIS
    Isolated Phase 3E Full-Stack Physical Replay & Soak Harness for SOMNISENSE.
.DESCRIPTION
    Starts ephemeral %TEMP% PostgreSQL 19 (never modifying host postgresql-x64-19 or PEMHTTPD-x64),
    launches ai-service (8090), simulator-worker (8095), Spring Boot backend (8081), and Vite LIVE frontend (5173),
    executes phase3e_e2e_runner.py and/or phase3e_soak_runner.py, and guarantees complete teardown of all
    child process trees and temporary directories in finally.
#>
[CmdletBinding()]
param(
    [ValidateSet('e2e', 'soak', 'both')]
    [string]$Mode = 'both',
    [int]$SoakDurationSeconds = 180,
    [int]$SoakSessions = 10,
    [int]$BackendPort = 8081,
    [int]$FrontendPort = 5173,
    [int]$AiPort = 8090,
    [int]$SimPort = 8095,
    [string]$SoakOutputPath = ''
)

$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$venvPython = 'C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe'
$backendDir = Join-Path $repoRoot 'backend'
$frontendDir = Join-Path $repoRoot 'frontend'
$aiDir = Join-Path $repoRoot 'ai-service'
$simDir = Join-Path $repoRoot 'simulator-worker'
$evidenceDir = Join-Path $repoRoot 'docs\qa\evidence\phase3e'
New-Item -ItemType Directory -Force -Path $evidenceDir | Out-Null

function New-RandomSecret([int]$Length = 48) {
    $bytes = New-Object byte[] ($Length)
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

function Start-IsolatedProcess($CommandLine, $WorkDir, $EnvMap, $OutLog, $ErrLog) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'cmd.exe'
    $psi.Arguments = "/s /c `"$CommandLine > `"$OutLog`" 2> `"$ErrLog`"`""
    $psi.WorkingDirectory = $WorkDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    foreach ($k in $EnvMap.Keys) {
        $psi.EnvironmentVariables[$k] = $EnvMap[$k]
    }
    return [System.Diagnostics.Process]::Start($psi)
}

function Wait-HttpOk($Url, [int]$TimeoutSeconds = 90, $Process = $null) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if ($Process -and $Process.HasExited) {
            throw "Process exited (code=$($Process.ExitCode)) before $Url became ready"
        }
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 3
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 300) { return }
        } catch {
            Start-Sleep -Milliseconds 600
        }
    }
    throw "Timed out waiting for $Url"
}

function Stop-ProcessTree([int]$ProcessId) {
    if ($ProcessId -gt 0) {
        & taskkill.exe /PID $ProcessId /T /F 2>$null | Out-Null
    }
}

function Resolve-DescendantPids([int]$RootPid, [string[]]$PreferredNames) {
    if ($RootPid -le 0) { return @() }
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name
    $byParent = @{}
    $byPid = @{}
    foreach ($item in $all) {
        $pidVal = [int]$item.ProcessId
        $ppidVal = [int]$item.ParentProcessId
        $byPid[$pidVal] = $item
        if (-not $byParent.ContainsKey($ppidVal)) { $byParent[$ppidVal] = New-Object System.Collections.ArrayList }
        [void]$byParent[$ppidVal].Add($pidVal)
    }
    $queue = New-Object System.Collections.Queue
    $visited = New-Object 'System.Collections.Generic.HashSet[int]'
    $queue.Enqueue($RootPid)
    [void]$visited.Add($RootPid)
    $found = @()
    while ($queue.Count -gt 0) {
        $cur = [int]$queue.Dequeue()
        $info = $byPid[$cur]
        if ($info) {
            $nameLower = ([string]$info.Name).ToLowerInvariant()
            if ($PreferredNames -contains $nameLower) {
                $found += $cur
            }
        }
        if ($byParent.ContainsKey($cur)) {
            foreach ($child in $byParent[$cur]) {
                if ($visited.Add([int]$child)) {
                    $queue.Enqueue([int]$child)
                }
            }
        }
    }
    return $found
}

$runId = [System.Diagnostics.Process]::GetCurrentProcess().Id
$pgDir = Join-Path $env:TEMP ("somni_pg_phase3e_" + $runId)
$logDir = Join-Path $env:TEMP ("somni_logs_phase3e_" + $runId)
$pwFile = Join-Path $env:TEMP ("somni_pw_phase3e_" + $runId + ".txt")
New-Item -ItemType Directory -Force -Path $logDir | Out-Null

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
$listener.Start()
$dbPort = $listener.LocalEndpoint.Port
$listener.Stop()

$dbPass = 'phase3e_' + (New-RandomSecret 16)
[System.IO.File]::WriteAllText($pwFile, $dbPass)

$pgProc = $null
$childProcs = @()

try {
    # Verify protected host services untouched before start
    $psqlCmd = (Get-Command psql -ErrorAction Stop).Source

    Write-Host "[Phase3E] Initializing ephemeral PostgreSQL 19 on 127.0.0.1:$dbPort..." -ForegroundColor Cyan
    $initProc = Start-Process -FilePath "initdb.exe" -ArgumentList "-D `"$pgDir`" -U postgres -A scram-sha-256 `"--pwfile=$pwFile`" -E UTF8 --locale=C" -Wait -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir "initdb.out") -RedirectStandardError (Join-Path $logDir "initdb.err")
    if ($initProc.ExitCode -ne 0) { throw "initdb failed" }

    $pgProc = Start-Process -FilePath "postgres.exe" -ArgumentList "-D `"$pgDir`" -p $dbPort -k `"$pgDir`" -h 127.0.0.1" -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logDir "pg_out.log") -RedirectStandardError (Join-Path $logDir "pg_err.log")
    for ($i = 0; $i -lt 40; $i++) {
        & pg_isready -h 127.0.0.1 -p $dbPort -U postgres 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Milliseconds 300
    }
    if ($LASTEXITCODE -ne 0) { throw "ephemeral postgres failed to start" }

    $env:PGPASSWORD = $dbPass
    & createdb -h 127.0.0.1 -p $dbPort -U postgres somnisense_e2e_db
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue

    $ingestionKey = New-RandomSecret 48
    $aiKey = New-RandomSecret 48
    $simKey = New-RandomSecret 48
    $adminUser = 'phase3e_admin'
    $adminPass = New-RandomSecret 20

    Write-Host "[Phase3E] Starting ai-service ($AiPort) and simulator-worker ($SimPort)..." -ForegroundColor Cyan
    $aiProc = Start-IsolatedProcess "`"$venvPython`" -m uvicorn app.main:app --host 127.0.0.1 --port $AiPort" $aiDir @{
        'AI_SERVICE_API_KEY' = $aiKey; 'AI_SERVICE_HOST' = '127.0.0.1'; 'AI_SERVICE_PORT' = "$AiPort"
    } (Join-Path $logDir "ai_out.log") (Join-Path $logDir "ai_err.log")
    $childProcs += $aiProc

    $simProc = Start-IsolatedProcess "`"$venvPython`" -m uvicorn app.main:app --host 127.0.0.1 --port $SimPort" $simDir @{
        'SIM_WORKER_INTERNAL_KEY' = $simKey; 'INGESTION_API_KEY' = $ingestionKey; 'BACKEND_BASE_URL' = "http://127.0.0.1:$BackendPort"; 'SIM_WORKER_HOST' = '127.0.0.1'; 'SIM_WORKER_PORT' = "$SimPort"
    } (Join-Path $logDir "sim_out.log") (Join-Path $logDir "sim_err.log")
    $childProcs += $simProc

    Wait-HttpOk "http://127.0.0.1:$AiPort/internal/ai/ready" 30 $aiProc
    Wait-HttpOk "http://127.0.0.1:$SimPort/internal/sim/ready" 30 $simProc

    Write-Host "[Phase3E] Starting Spring Boot backend ($BackendPort)..." -ForegroundColor Cyan
    $beProc = Start-IsolatedProcess "mvnw.cmd spring-boot:run -o -B `"-Dspring-boot.run.arguments=--server.port=$BackendPort`"" $backendDir @{
        'SERVER_PORT' = "$BackendPort"
        'DB_URL' = "jdbc:postgresql://127.0.0.1:$dbPort/somnisense_e2e_db"
        'DB_USERNAME' = 'postgres'
        'DB_PASSWORD' = $dbPass
        'INGESTION_API_KEY' = $ingestionKey
        'AI_SERVICE_BASE_URL' = "http://127.0.0.1:$AiPort"
        'AI_SERVICE_API_KEY' = $aiKey
        'AI_SCHEDULER_ENABLED' = 'true'
        'AI_SCHEDULER_FIXED_DELAY_MS' = '2000'
        'SIM_WORKER_BASE_URL' = "http://127.0.0.1:$SimPort"
        'SIM_WORKER_INTERNAL_KEY' = $simKey
        'SIM_INGESTION_BASE_URL' = "http://127.0.0.1:$BackendPort"
        'CORS_ALLOWED_ORIGINS' = "http://localhost:$FrontendPort,http://127.0.0.1:$FrontendPort"
        'SOMNISENSE_ADMIN_USERNAME' = $adminUser
        'SOMNISENSE_ADMIN_EMAIL' = 'phase3e_admin@test.local'
        'SOMNISENSE_ADMIN_PASSWORD' = $adminPass
    } (Join-Path $logDir "be_out.log") (Join-Path $logDir "be_err.log")
    $childProcs += $beProc
    Wait-HttpOk "http://127.0.0.1:$BackendPort/api/v1/health" 120 $beProc

    Write-Host "[Phase3E] Starting React Vite LIVE frontend ($FrontendPort)..." -ForegroundColor Cyan
    $feProc = Start-IsolatedProcess "npx vite --host 127.0.0.1 --port $FrontendPort --strictPort" $frontendDir @{
        'VITE_USE_MOCK_API' = 'false'
        'VITE_API_BASE_URL' = "http://127.0.0.1:$BackendPort/api/v1"
    } (Join-Path $logDir "fe_out.log") (Join-Path $logDir "fe_err.log")
    $childProcs += $feProc
    Wait-HttpOk "http://127.0.0.1:$FrontendPort" 45 $feProc

    $env:E2E_BACKEND_URL = "http://127.0.0.1:$BackendPort"
    $env:E2E_FRONTEND_URL = "http://127.0.0.1:$FrontendPort"
    $env:E2E_ADMIN_USER = $adminUser
    $env:E2E_ADMIN_PASSWORD = $adminPass
    $env:E2E_INGESTION_KEY = $ingestionKey
    $env:E2E_DB_HOST = '127.0.0.1'
    $env:E2E_DB_PORT = "$dbPort"
    $env:E2E_DB_USER = 'postgres'
    $env:E2E_DB_NAME = 'somnisense_e2e_db'
    $env:E2E_DB_PASSWORD = $dbPass
    $env:E2E_PSQL_PATH = $psqlCmd

    if ($Mode -eq 'e2e' -or $Mode -eq 'both') {
        Write-Host "[Phase3E] Running phase3e_e2e_runner.py..." -ForegroundColor Green
        & $venvPython (Join-Path $PSScriptRoot 'phase3e_e2e_runner.py')
        if ($LASTEXITCODE -ne 0) { throw "phase3e_e2e_runner.py exited with $LASTEXITCODE" }
    }

    if ($Mode -eq 'soak' -or $Mode -eq 'both') {
        if ($Mode -eq 'both') {
            # Clean DB tables cleanly between E2E and Soak for crisp per-run DB reconciliation
            $env:PGPASSWORD = $dbPass
            & $psqlCmd -X -h 127.0.0.1 -p $dbPort -U postgres -d somnisense_e2e_db -v ON_ERROR_STOP=1 -c "TRUNCATE TABLE sensor_readings, predictions, inference_window_jobs, simulation_runs, monitoring_sessions, device_assignments, devices, patient_medical_details, patient_contacts, patients, audit_logs;" | Out-Null
            Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
        }
        $aiChildPids = Resolve-DescendantPids $aiProc.Id @('python.exe')
        $simChildPids = Resolve-DescendantPids $simProc.Id @('python.exe')
        $beChildPids = Resolve-DescendantPids $beProc.Id @('java.exe')
        $targetPairs = @()
        foreach ($idVal in $aiChildPids) { $targetPairs += "ai_sidecar:$idVal" }
        foreach ($idVal in $simChildPids) { $targetPairs += "sim_worker:$idVal" }
        foreach ($idVal in $beChildPids) { $targetPairs += "backend_jvm:$idVal" }
        if ($pgProc -and -not $pgProc.HasExited) { $targetPairs += "temp_postgres:$($pgProc.Id)" }
        $pidList = (($targetPairs | ForEach-Object { ($_ -split ':')[1] }) -join ',')
        $targetArg = ($targetPairs -join ',')
        Write-Host "[Phase3E] Resolved child target telemetry: $targetArg" -ForegroundColor Cyan
        Write-Host "[Phase3E] Running phase3e_soak_runner.py (sessions=$SoakSessions, duration=${SoakDurationSeconds}s)..." -ForegroundColor Green
        $soakArgs = @(
            (Join-Path $PSScriptRoot 'phase3e_soak_runner.py'),
            '--sessions', "$SoakSessions",
            '--duration-seconds', "$SoakDurationSeconds",
            '--monitor-pids', $pidList,
            '--monitor-targets', $targetArg
        )
        if (-not [string]::IsNullOrWhiteSpace($SoakOutputPath)) {
            $soakArgs += @('--output-path', $SoakOutputPath)
        }
        & $venvPython @soakArgs
        if ($LASTEXITCODE -ne 0) { throw "phase3e_soak_runner.py exited with $LASTEXITCODE" }
    }
    Write-Host "[Phase3E] ALL REQUESTED RUNS SUCCEEDED" -ForegroundColor Green
}
catch {
    Write-Host "[Phase3E] ERROR: $($_.Exception.Message)" -ForegroundColor Red
    foreach ($lf in @('be_out.log','be_err.log','ai_err.log','sim_err.log','fe_err.log','pg_err.log')) {
        $p = Join-Path $logDir $lf
        if (Test-Path $p) {
            Write-Host "--- TAIL $lf ---" -ForegroundColor Yellow
            Get-Content $p -Tail 25 -ErrorAction SilentlyContinue
        }
    }
    throw
}
finally {
    Write-Host "[Phase3E] Cleaning up processes and temporary directories..." -ForegroundColor Cyan
    foreach ($p in $childProcs) {
        if ($p -and -not $p.HasExited) { Stop-ProcessTree $p.Id }
    }
    if ($pgProc -and -not $pgProc.HasExited) { Stop-ProcessTree $pgProc.Id }
    Start-Sleep -Milliseconds 700
    Remove-Item -Recurse -Force $pgDir, $logDir -ErrorAction SilentlyContinue
    Remove-Item -Force $pwFile -ErrorAction SilentlyContinue
    foreach ($v in @('E2E_ADMIN_USER','E2E_ADMIN_PASSWORD','E2E_INGESTION_KEY','E2E_DB_PASSWORD')) {
        Remove-Item "Env:$v" -ErrorAction SilentlyContinue
    }
}
