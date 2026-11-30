# SOMNISENSE — Phase 3E Sensor Replay & Fault-Injection Test Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3E-SENSOR-REPLAY-REPORT |
| **Date** | 2026-11-28 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Target Branch / Base Commit** | `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Harness & Evidence** | [run_phase3e_live.ps1](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/run_phase3e_live.ps1), [phase3e_e2e_runner.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/phase3e_e2e_runner.py), [phase3e_e2e_results.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/phase3e_e2e_results.json) |
| **Frozen Model Artifact** | `phase7_model_c:1.0.0` (unmodified) |
| **Quality Engine** | `phase3b_sqe:1.0.0` (unmodified) |

---

## 1. Execution Summary

All 35 scenario streams ran exclusively through Spring Boot's public HTTP ingestion contract (`POST /api/v1/ingestion/readings`) authenticated via `X-Ingestion-Key`, against isolated ephemeral PostgreSQL 19, `ai-service` (`:8090`), `simulator-worker` (`:8095`), Spring Boot (`:8081`), and React Vite LIVE (`:5173`). Zero rows were inserted directly into PostgreSQL.

| Metric | Observed Result |
|---|---|
| **Wall Elapsed Time** | `247.42 s` (`15:43:47` – `15:48:00` UTC) |
| **Provisioned PHYSICAL Sessions** | `35` (`PENDING -> ENROLLED -> assigned -> ACTIVE`) |
| **Adapter Generated / Sent Frames** | `2378` generated / `2451` transmitted (includes injected duplicates & split-channel halves) |
| **Accepted vs. PostgreSQL Persisted Rows** | `2428` accepted = `2428` DB rows (`2428` distinct `(device_id, reading_key)` keys — **100% parity**) |
| **Duplicate / Out-of-Range / Rejected Items** | `20` duplicates, `2` `OUT_OF_MODEL_RANGE`, `3` per-item contract rejections, `0` rejected HTTP requests, `0` retries |
| **HTTP Ingestion Latency (p50 / p95 / p99)** | `30.278 ms / 33.165 ms / 36.202 ms` across `178` requests |
| **Evaluated Predictions / Backfill Jobs** | `636` predictions, `7` backfill re-evaluations, `0` prediction `ERROR` rows, `0` deadlocks |
| **Bundle Secret Scan & Session Cleanup** | `0` leaked secrets in `frontend/dist`; `finalDashboardActiveSessions = 0` after session end |

---

## 2. Authentication, Security & Storage Contract Verification

| Check | Expected | Observed HTTP / Code |
|---|---|---|
| Missing `X-Ingestion-Key` on `POST /api/v1/ingestion/readings` | `401 Unauthorized` | `401` |
| Invalid `X-Ingestion-Key` | `401 Unauthorized` | `401` |
| Unauthenticated `GET /api/v1/dashboard/summary` | `401 Unauthorized` | `401` |
| Session creation without `X-XSRF-TOKEN` | `403 Forbidden` | `403` |
| Authenticated staff session cookie on `@Order(1)` ingestion path | `401 Unauthorized` | `401` |
| Non-null `simulationRunId`/`workerGeneration`/`workerInstanceId` on `PHYSICAL` device | `409 Conflict` | `409` |
| Mismatched active `sessionCode` | `409 Conflict` | `409` |
| Unknown `deviceCode` | `404 Not Found` | `404` |
| Future timestamp (`+90s > +10s` skew) | Per-item `MEASURED_AT_IN_FUTURE` | `MEASURED_AT_IN_FUTURE` |
| Pre-session timestamp (`-30s < -10s` skew) | Per-item `MEASURED_AT_BEFORE_SESSION` | `MEASURED_AT_BEFORE_SESSION` |
| Storage below-range SpO2 (`35.0%`) | Per-item `SPO2_OUT_OF_RANGE` | `SPO2_OUT_OF_RANGE` |

Additionally, adapter development uncovered and verified a live boundary requirement: because Spring Boot timestamps `MonitoringSession.startedAt` with microsecond precision (e.g., `.932242Z`), truncating `measuredAt` to milliseconds shifted `startedAt + 20s` backwards by `0.242 ms` into integer bucket `19` rather than `20`. Updating `format_utc_iso` in [physical_sensor_adapter.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3e/physical_sensor_adapter.py) to `timespec="microseconds"` resolved the boundary skew deterministically.

---

## 3. Scenario Matrix Results (Sections A–E)

### 3.1 Section A — Valid Physiological Scenarios (`[0, 120s]` scoped windows)

| Scenario Key | Windows (`<=120s`) | Observed Prediction Statuses | Observed Classifications | Quality Status |
|---|---|---|---|---|
| `A_NORMAL` | `6` | `COMPLETED` (all 6) | `NORMAL` (all 6) | `VALID` (all 6) |
| `A_OSA` | `6` | `NEEDS_REVIEW` (all 6) | `APNEA_EVENT` (all 6) | `VALID` (all 6) |
| `A_HYPO` | `7` | `5 x NEEDS_REVIEW`, `2 x COMPLETED` | `5 x APNEA_EVENT`, `2 x NORMAL` | `VALID` (all 7) |
| `A_CSA` | `6` | `NEEDS_REVIEW` (all 6) | `APNEA_EVENT` (all 6) | `VALID` (all 6) |

### 3.2 Section B — BLE Jitter, Reordering, Duplicates & Conflicting Bucket Resolution

| Scenario | Description | Observed Result |
|---|---|---|
| `B_JITTER` | `60` source frames -> reversed batches, out-of-order packets, `20%` duplicate frames, `split_channels=True` -> `130` frames across `9` HTTP batches (`10` duplicates injected) | `COMPLETED` · `NORMAL` · `confidenceScore=0.169723` · `inputQualityStatus=VALID` · `overallStatus=TRUSTWORTHY` |
| `B_CONFLICT` | Initial bucket `20` set to `SpO2=45.0%` (`OUT_OF_MODEL_RANGE`), overridden at newer `measuredAt`/`receivedAt` by SpO2-only `96.0%` | `COMPLETED` · `NORMAL` · `confidenceScore=0.376017` · `inputQualityStatus=VALID` · `overallStatus=TRUSTWORTHY` |

### 3.3 Section C — Phase 3A.2 Fragmented Late Delivery, Coverage Readiness & Bounded Age Policy

| Case | Delivery Sequence | Observed Window 0 State | SQE / Reason Code |
|---|---|---|---|
| `C1_CONTIG4` | 4 waves (`0-20`, `20-35`, `35-50` stayed REJECTED, `50-60` recovered) | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C2_GAP5` | `0-20`, `20-35` (stayed REJECTED), `40-60` (`5s` gap -> recovered), late `35-40` immutable | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C3_PARALLEL` | Concurrent threads delivering `20-40` and `40-60` | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C4_REV` | Reverse chunks `[45-60)`, `[30-45)`, `[20-30)` | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C5_SPLIT` | SpO2-only `20-60` (held REJECTED) followed by HR-only `20-60` | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C6_DUPREC` | Duplicate `0-10` + genuine `20-60` reconnect burst | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C7_AGE_OK` | Remaining `20-60` delivered at `~168.0 s` post-`windowEnd` (`<= 180 s`) | `COMPLETED` (`VALID`) | `TRUSTWORTHY` |
| `C8_AGE_EXP` | Remaining `20-60` delivered at `~184.47 s` post-`windowEnd` (`> 180 s`) | `REJECTED` (`REJECTED`) | `SPO2:REJECT_GAP_DOMINATED_40S;HR:REJECT_GAP_DOMINATED_40S` |
| `C9_COMPLETED` | Complete initially; received late extra sample post-completion | `COMPLETED` (`VALID`) | Remains immutable `TRUSTWORTHY` |
| `C10_INELIG` | Stuck flatline `88/72`; later physiological chunk sent | `REJECTED` (`REJECTED`) | `SPO2_FLATLINE_SUSPECTED;HR_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE` |

### 3.4 Section D — Phase 3B Sensor Quality Scenarios (`B1`–`B8`)

| Scenario | Window 0 Status | Input Quality | SQE Reason / Verification |
|---|---|---|---|
| `D_B1` (Healthy physiology) | `COMPLETED` | `VALID` | `TRUSTWORTHY`, model prediction generated |
| `D_B2` (Abrupt flatline `88/72`) | `REJECTED` | `REJECTED` | `SPO2_FLATLINE_SUSPECTED;HR_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE` (`predictedClass=null`, `confidenceScore=null`) |
| `D_B3` (`50/30` extreme flatline) | `REJECTED` | `REJECTED` | `SPO2_FLATLINE_SUSPECTED;HR_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE` |
| `D_B4` (SpO2-only frozen `97%`) | `REJECTED` | `DEGRADED` | `SPO2_FLATLINE_SUSPECTED;PARTIAL_CHANNEL_FAILURE` |
| `D_B5` (HR-only frozen `68`) | `REJECTED` | `DEGRADED` | `HR_FLATLINE_SUSPECTED;PARTIAL_CHANNEL_FAILURE` |
| `D_B6` (High-frequency noise) | `REJECTED` | `REJECTED` | `EXCESSIVE_SIGNAL_NOISE` |
| `D_B7` (Monotonic SpO2 drift `97->91`) | `REJECTED` | `REJECTED` | `SENSOR_DRIFT_SUSPECTED` |
| `D_B8` (`0-60s` flat -> `60-120s` valid recovery) | `REJECTED` (`W0`) | `REJECTED` (`W0`) | `[60, 120)` recovery window reached `COMPLETED` (`VALID`) |

### 3.5 Section E — Telemetry Dropouts, Gaps, Spikes, OOM & Connectivity

| Case | Window 0 Outcome | Input Quality | Error / Reason Code |
|---|---|---|---|
| `E_SPO2_DROP` | `REJECTED` | `REJECTED` | `SPO2:REJECT_EMPTY` |
| `E_HR_DROP` | `REJECTED` | `REJECTED` | `HR:REJECT_EMPTY` |
| `E_BOTH_DROP` | `REJECTED` | `REJECTED` | `SPO2:REJECT_EMPTY;HR:REJECT_EMPTY` |
| `E_GAP5` (`5s` missing) | `COMPLETED` | `VALID` | `None` (passes `<=5s` coverage gate) |
| `E_GAP6` (`6s` missing) | `REJECTED` | `DEGRADED` | `SPO2:SENSITIVITY_ONLY_GAP_6S;HR:SENSITIVITY_ONLY_GAP_6S` |
| `E_GAP15` (`15s` missing) | `REJECTED` | `DEGRADED` | `SPO2:SENSITIVITY_ONLY_GAP_15S;HR:SENSITIVITY_ONLY_GAP_15S` |
| `E_GAP18` (`18s` missing) | `REJECTED` | `REJECTED` | `SPO2:REJECT_GAP_DOMINATED_18S;HR:REJECT_GAP_DOMINATED_18S` |
| `E_GAP30` (`30s` missing) | `REJECTED` | `REJECTED` | `SPO2:REJECT_GAP_DOMINATED_30S;HR:REJECT_GAP_DOMINATED_30S` |
| `E_REC_FREEZE` (`20s` gap then `88/72` freeze on reconnect) | `REJECTED` (`W0` + post-reconnect `W1`) | `REJECTED` | `W0`: `SPO2:REJECT_GAP_DOMINATED_20S;HR:REJECT_GAP_DOMINATED_20S`; post-reconnect `[60, 120)` window: `SPO2_FLATLINE_SUSPECTED;HR_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE` (`SENSOR_INTEGRITY_FAILURE`) |
| `E_SPIKE` (`1s` isolated `82%` spike) | `REJECTED` | `DEGRADED` | `POSSIBLE_MOTION_ARTIFACT` |
| `E_OOM` (`45%` SpO2 at `t=30s`) | `REJECTED` | `REJECTED` | `SPO2:OUT_OF_MODEL_RANGE` |

**Connectivity lifecycle observations (`E_GAP18` + Soak):**
- **Early E2E `STALE` poll note:** `sectionE.deviceStaleCheck` sampled `E_GAP18` at `sec=80` (`~29.9s` after `T=52s`), just inside the `30s` threshold, returning `CONNECTED`. Live `STALE` state (`30s < age <= 120s`) was verified in both the Chromium dashboard UI (`01_phase3e_dashboard_physical_active.png`, `03_phase3e_patient_b2_rejected.png`, `04_phase3e_patient_c1_backfill_recovered.png`) and the soak suite (`PHY-SOAK-03: STALE`, `PHY-SOAK-04: STALE`).
- **`DISCONNECTED` & Reconnect:** At `>120s` silence, `E_GAP18` transitioned to `DISCONNECTED`; sending fresh frames at `t=120s` restored `CONNECTED`.

---

## 4. Live Chromium Playwright UI Verification (`LIVE` Build)

Five screenshots were captured headlessly against `http://127.0.0.1:5173` (connected to live Spring Boot `:8081`) with **`0` page errors** and **`0` console errors**:
1. [01_phase3e_dashboard_physical_active.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/01_phase3e_dashboard_physical_active.png) — 35 active `PHYSICAL` sessions, live `Stale`/`Disconnected`/`Connected` badges, `Rejected / Integrity failure` for `PT-3E-ERFRZ`.
2. [02_phase3e_patient_osa_physical.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/02_phase3e_patient_osa_physical.png) — `PT-3E-AOSA` showing `Needs review` / `Apnea event` windows, uncalibrated model scores (`68.7%`–`98.3%`), `Valid signal` / `Trustworthy signal`, and live SpO2/HR charts.
3. [03_phase3e_patient_b2_rejected.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/03_phase3e_patient_b2_rejected.png) — `PT-3E-B2` showing `Rejected` / `Integrity failure` with `--` class/score (`null` preserved).
4. [04_phase3e_patient_c1_backfill_recovered.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/04_phase3e_patient_c1_backfill_recovered.png) — `PT-3E-C1` showing Window 0 recovered to `Completed` / `Normal` / `16.9%` (`Valid signal`, `Trustworthy signal`).
5. [05_phase3e_mobile_dashboard.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3e/05_phase3e_mobile_dashboard.png) — Mobile (`390x844`) responsive Overview layout without broken overlap.
