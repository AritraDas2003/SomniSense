# SOMNISENSE — Phase 3E Long-Duration Stability & Soak Validation Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3E-STABILITY-SOAK-REPORT |
| **Date** | 2026-11-28 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Runner & Evidence** | [phase3e_soak_runner.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/phase3e_soak_runner.py), [phase3e_soak_results.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/phase3e_soak_results.json) |
| **Target Full Endurance / Executed Duration** | `7200 s` (120 min target) / **`180 s` executed (`wall=195.22 s`)** |
| **Full 120-Minute Endurance Status** | **`NOT VERIFIED`** (`full120MinVerified = false`) |

---

## 1. Test Profile & Fault Injection Summary

Ten concurrent `PHYSICAL` monitoring sessions (`PHY-SOAK-01` .. `PHY-SOAK-10`, seeded `seed=35000`) streamed 1 Hz physiology (`normal_sleep`, `severe_osa`, `moderate_hypopnea`, `cheyne_stokes_csa`) across HTTP `POST /api/v1/ingestion/readings` while executing the following realistic disturbances and monitoring load:

- **Concurrent UI/Operator Polling:** Periodic `GET /api/v1/dashboard/summary` polling (`38` requests across the `195.22 s` run).
- **Scheduled Outages & Reconnects:**
  - `PHY-SOAK-03`: went offline (`35s` gap `[35..70)`), entered `STALE` (`>30s`), then reconnected via buffered backfill (`[35..70)` delivered at `t=75s`).
  - `PHY-SOAK-04`: went offline (`35s` gap `[60..95)`), observed `STALE` (`>30s`), then reconnected via buffered backfill (`[60..95)` delivered at `t=102s`).
- **Late Backfill Processing:** Backfill scheduler re-evaluated recovered windows cleanly while ongoing 1 Hz frames continued on all other sessions.

---

## 2. Measured Telemetry & Database Reconciliation

| Metric | Measured Result |
|---|---|
| **Concurrent Physical Sessions** | `10` |
| **Executed Stream Duration / Wall Time** | `180 s` / `195.22 s` |
| **Generated / Sent / Accepted Frames** | `1800` / `1800` / `1800` |
| **PostgreSQL `sensor_readings` / Distinct Keys** | `1800` rows / `1800` unique `(device_id, reading_key)` (**100% parity**) |
| **Duplicates / Rejected Items / Failed HTTP Requests** | `0` duplicates / `0` rejected / `0` HTTP errors / `0` retries |
| **Ingestion HTTP Request Count** | `320` requests |
| **Ingestion Latency (`p50 / p95 / p99`)** | `23.385 ms / 33.697 ms / 49.753 ms` |
| **Predictions Persisted / Backfilled** | `130` total predictions / `6` backfilled predictions |
| **Pending Retries / Exhausted Failures** | `0` pending / `0` exhausted failures |
| **DB Rollbacks / Deadlocks** | `0` `xact_rollbacks` / `0` `deadlocks` |
| **PostgreSQL Buffer Hit / Disk Read Blocks** | `97,742` `blks_hit` / `35` `blks_read` (~99.96% cache hit) |
| **Stale Transitions Verified Before Reconnect** | `PHY-SOAK-03 = STALE`, `PHY-SOAK-04 = STALE` |
| **Dashboard Summary Polls (`count / errors`)** | `38` polls / `0` errors |
| **Dashboard Polling Latency (`p50 / p95 / p99`)** | `26.381 ms / 37.074 ms / 46.835 ms` |

---

## 3. Process Resource Observations & Telemetry Caveats

Six periodic process snapshots were sampled from `t=0.3s` through `t=194.3s`:
- **Ephemeral PostgreSQL process (`postgres.exe` PID `10776`):** working set remained flat (`31.59 MB` at `t=0.3s` -> `31.57 MB` at `t=194.3s`; `3.64 MB -> 3.55 MB` private bytes) with `0` deadlocks and `0` rollbacks.
- **Process-tree sampling limitation:** [run_phase3e_live.ps1](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/run_phase3e_live.ps1) launches child services via `cmd.exe /s /c ...`, so filtering by direct `Id` captured the outer `cmd.exe` wrapper processes (`7.57 -> 7.53 MB` and `10.74 -> 10.70 MB`) and `postgres.exe`, rather than child JVM (`java.exe`) and Python (`python.exe`) worker heap/RSS growth directly.
- **Bounded 180s Duration Scope:** While the bounded `180 s` (`10`-session) soak passed with `0` errors, `0` deadlocks, `0` rollbacks, `100%` data parity, and sub-`50 ms` p99 ingestion/dashboard latencies, a full continuous **120-minute (`7200 s`) soak was NOT executed** in this session and remains **`NOT VERIFIED`** for overnight memory-growth or long-term connection-pool drift.
