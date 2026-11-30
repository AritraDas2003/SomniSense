# SOMNISENSE Phase 4.5 — Controlled 10-Minute Stability & Performance Report

**Audit Date:** 2026-11-30  
**Test Classification:** Controlled `10`-minute synthetic monitoring stability test *(explicitly NOT a multi-hour / 120-minute endurance test)*  
**Gate G Verdict:** **PASS**

---

## 1. Execution Scope & Telemetry Conditions

Recorded in [`stability_10min_telemetry.json`](../evidence/phase4_5/stability_10min_telemetry.json) and [`stability_posttest_summary.json`](../evidence/phase4_5/stability_posttest_summary.json):

- **Start UTC -> End UTC:** `2026-11-30T11:00:37Z` -> `2026-11-30T11:10:47Z` (**Actual Elapsed:** `609.84 s` / `10.16` min).
- **Dedicated QA Synthetic Fixture:** Patient `PT-TFNGW2DQ` (`QA45-STAB-163016`), Device `DEV-QA45-STAB-163016`, Session `SES-20261130-URU9JR`, Scenario `severe_osa` (`seed=42`, `cadenceHz=1.0`, `playbackSpeed=1.0`).
- **Original Demonstration Record Integrity:** `PT-UBAPY9YJ` remained completely untouched (`66` readings before and after test).

---

## 2. Ingestion, Prediction, SQE & Availability Results

| Metric | Observed Result |
|---|---|
| Periodic Samples Captured | `31` samples (`t = 0.0 s` to `t = 600.0 s`, `20 s` cadence) |
| Authenticated & Health Poll Requests | `124` HTTP requests (`/api/v1/health`, `/readings/latest`, `/predictions/latest`, `/predictions`) |
| HTTP 5xx / Unexpected Failures | **`0`** (`0.0%` error rate across `124` requests) |
| Readings Ingestion Progression | Linear `1 Hz` growth: `15` (`t=0s`) -> `75` (`60s`) -> `315` (`300s`) -> `614` (`600s`) -> **`619` final readings** |
| Window Predictions Generated | `0` (`0–40s` warmup) -> `2` (`60s`) -> `26` (`300s`) -> **`56` final predictions** |
| SQE Statuses Observed (`sensorQuality`) | `["TRUSTWORTHY"]` consistently across all evaluated windows |
| PostgreSQL Active Connections | Steady `11` connections (`min=11`, `max=11`) |
| Clean Shutdown (`POST /sessions/{id}/end`) | Exited cleanly to `ENDED`; `/internal/sim/ready` reported `activeRuns = 0`, `status = READY` |

---

## 3. Container CPU, Memory & Restart Stability (Workstation Docker Desktop WSL2)

Measured via `docker stats --no-stream` and `docker inspect` across all `31` intervals:

| Container | Initial Memory -> Final Memory | First -> Last / Max CPU % | Health Status (`31/31`) | Max Restarts |
|---|---|---|---|---:|
| `somnisense-postgres-1` | `71.53 MiB` -> `70.93 MiB` | `0.24%` -> `0.13%` (max `0.68%`) | `healthy` | **`0`** |
| `somnisense-backend-1` | `459.4 MiB` -> `465.4 MiB` | `8.40%` -> `0.53%` (max `15.69%`) | `healthy` | **`0`** |
| `somnisense-ai-service-1` | `182.9 MiB` -> `184.7 MiB` | `0.13%` -> `0.12%` (max `19.33%`) | `healthy` | **`0`** |
| `somnisense-simulator-worker-1` | `88.03 MiB` -> `87.50 MiB` | `0.74%` -> `0.70%` (max `20.03%`) | `healthy` | **`0`** |
| `somnisense-frontend-1` | `23.17 MiB` -> `23.61 MiB` | `0.00%` -> `0.00%` (max `0.00%`) | `healthy` | **`0`** |

Combined memory footprint across the entire 5-service stack remained **`~832 MiB`** (`< 7.2%` of the `11.5 GiB` Docker WSL2 limit) with zero memory creep or container restarts.

---

## 4. API Latency & Windows Loopback Diagnostic Note

During the 10-minute stability script, Python `urllib.request` polling against `http://localhost:8088` measured `2,035.65–2,100.89 ms` per request. Follow-up comparative probing ([`stability_posttest_summary.json`](../evidence/phase4_5/stability_posttest_summary.json)) proved this overhead came from Windows DNS/TCP fallback, not backend processing time:

- **Direct IPv4 (`http://127.0.0.1:8088/api/v1/health`, 5 probes):** `50.07`, `15.69`, `2.75`, `28.78`, `16.00` ms (**median `16.0 ms`**)
- **`http://localhost:8088/api/v1/health` (5 probes):** `2078.98`, `2068.61`, `2041.51`, `2052.33`, `2071.58` ms

**Cause:** [`compose.yaml`](../../../compose.yaml) explicitly binds the published frontend port to IPv4 `127.0.0.1:8088` (`APP_BIND_ADDRESS=127.0.0.1`). Windows HTTP clients resolving `localhost` try `[::1]:8088` first and incur a ~`2,000 ms` IPv6 TCP fallback timeout before connecting cleanly on `127.0.0.1:8088`. Real server-side latency through Nginx -> Spring Boot -> PG19 is **`~3–50 ms`**. (Benchmarks reflect single-workstation Docker Desktop WSL2 synthetic execution and are not cross-machine or production throughput figures.)
