# SOMNISENSE — Phase 4.1 Endurance & Direct Child Process Telemetry Report

| Field | Verified Value |
|---|---|
| **Harness & Runner** | [scripts/qa/phase3e/run_phase3e_live.ps1](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/run_phase3e_live.ps1), [scripts/qa/phase3e/phase3e_soak_runner.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/phase3e_soak_runner.py) |
| **Evidence Output** | [docs/qa/evidence/phase4_1/phase4_1_soak_results.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase4_1/phase4_1_soak_results.json) |
| **Target Full Bench Soak / Executed Duration** | `7,200 s` (120 min target) / **`300 s` executed (`wall = 315.22 s`)** |
| **120-Minute Endurance Status** | **`NOT VERIFIED`** (`full120MinVerified = false`) — shortened `300 s` soak executed due to interactive turn wall-clock constraints; **NOT** claimed as 120-minute endurance |
| **Direct Child Process Telemetry Bug (`AUD-007`)** | **`FIXED`** (wrapper `cmd.exe` PID bug replaced by isolated parent-tree `Resolve-DescendantPids`) |

---

## 1. Telemetry Root-Cause Fix

Previously, `run_phase3e_live.ps1` passed `$aiProc.Id` and `$beProc.Id` directly to `phase3e_soak_runner.py`. Because `Start-IsolatedProcess` launches services via `cmd.exe /s /c ...`, Windows recorded only the outer `cmd.exe` wrappers (`~7.5 MB` / `~10.7 MB`).

**Implemented Fix:**
- `Resolve-DescendantPids` inside `run_phase3e_live.ps1` performs a breadth-first traversal of `Win32_Process.ParentProcessId` rooted **strictly** inside the harness's own `$aiProc`, `$simProc`, `$beProc`, and `$pgProc` trees (`python.exe` / `java.exe`), never enumerating or killing unrelated host processes.
- `phase3e_soak_runner.py` now parses `--monitor-targets` (`role:pid`), records `60` periodic snapshots (`t=0.4s..310.8s`), and summarizes `startup`, `peakWorkingSetMB`, `peakPrivateMB`, `maxCpuSec`, and `end` per process without touching historical Phase 3E artifacts (`--output-path` targets Phase 4.1 evidence).

---

## 2. Measured `300 s` Concurrent Physical Soak Results (`10` Sessions, Seed `35000`)

| Metric Category | Measured Result (`300 s` Run) |
|---|---|
| **Executed Duration / Wall Elapsed** | `300 s` / `315.22 s` (`full120MinVerified = false`) |
| **Generated / Sent / Accepted Readings** | `3,000` / `3,000` / `3,000` (**100% parity** vs DB) |
| **PostgreSQL `sensor_readings` / Distinct Keys** | `3,000` / `3,000` (`0` duplicates, `0` rejected, `0` HTTP retries) |
| **Ingestion HTTP Requests & Latency (`p50 / p95 / p99`)** | `560` requests; `21.830 ms / 31.982 ms / 44.087 ms` |
| **Predictions Persisted / Bounded Backfills** | `250` predictions / `6` recovered backfills (`0` pending retries, `0` exhausted) |
| **Database Contention & Cache** | `0` deadlocks, `0` `xact_rollbacks`, `147,861` `blks_hit`, `35` `blks_read` |
| **Stale Reconnect Transitions Observed** | `PHY-SOAK-03 = STALE`, `PHY-SOAK-04 = STALE` prior to reconnect burst |
| **Dashboard API Polls & Latency (`p50 / p95 / p99`)** | `60` polls / `0` errors; `27.268 ms / 37.369 ms / 68.436 ms` |

---

## 3. Direct Child Process CPU & Memory Telemetry (`60` Snapshots, `0.4 s` -> `310.8 s`)

*(Note: `uv`-managed Windows virtualenvs fork a `4.1 MB` Python shim (`32972`, `13336`) alongside the active `python.exe` uvicorn worker (`18276`, `32852`), and `mvnw.cmd` spawns Maven JVM (`32016`) + Spring Boot forked app JVM (`32020`).)*

| Process Role (`Name`, `PID`) | Startup WS (`MB`) | Peak WS (`MB`) | End WS (`MB`) | End Private (`MB`) | CPU Delta (`s`) | Restarts |
|---|---:|---:|---:|---:|---:|---:|
| **`backend_jvm`** (`java`, `32020`) | `371.59` | `388.55` | `388.46` | `448.14` | `+6.625` (`9.969 -> 16.594`) | `0` |
| **`backend_jvm` (mvnw)** (`java`, `32016`) | `138.88` | `138.88` | `138.87` | `284.43` | `+0.093` (`10.891 -> 10.984`) | `0` |
| **`ai_sidecar`** (`python`, `18276`) | `174.52` | `179.43` | `179.43` | `1655.15` | `+1.578` (`1.234 -> 2.812`) | `0` |
| **`sim_worker`** (`python`, `32852`) | `67.77` | `67.83` | `67.83` | `791.03` | `+0.359` (`0.453 -> 0.812`) | `0` |
| **`temp_postgres`** (`postgres`, `30908`) | `31.60` | `31.71` | `31.71` | `3.66` | `+0.031` (`0.078 -> 0.109`) | `0` |

**Memory & Endurance Scope:** Over `300 s`, working set growth across active processes remained tiny (`+16.87 MB` JVM heap warmup, `+4.91 MB` AI sidecar, `+0.06 MB` simulator worker, `+0.11 MB` Postgres) with `0` restarts and `0` backlog growth (`pending_retries=0`). However, a continuous **120-minute (`7,200 s`) overnight soak** remains **`NOT VERIFIED`** for multi-hour JVM GC drift and must be run offline using `-SoakDurationSeconds 7200`.
