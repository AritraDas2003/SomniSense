# SOMNISENSE Complete System Validation Campaign — Step 2E: Comprehensive Full-Stack End-to-End Validation

- **Campaign Step:** Step 2E (Full-Stack End-to-End Validation — 5-Component Integrated System & Chromium Playwright UI)
- **Execution Date:** 2026-11-27
- **Repository:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`
- **Branch:** `stage4/continuous-monitoring-simulator`
- **Baseline Commit (`HEAD`):** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Verdict:** **STEP 2E PASS WITH WARNINGS**

> **Verdict Rationale:** All eleven acceptance gates (**Gates A–K**) passed end-to-end against an isolated live five-component SOMNISENSE deployment (ephemeral PostgreSQL 19.0 with Flyway `V1`–`V6`, Python FastAPI `ai-service` with frozen Model C `phase7_model_c:1.0.0`, standalone Python `simulator-worker`, Spring Boot `4.2.0` on port `8081` with the Stage 4 scheduler enabled, and Vite `8.3.8` / React `19` in `LIVE` mode on port `5173`). Across `10` synthetic patients (`7` concurrent streaming Wave 1 sessions, `1` dedicated AI-outage recovery session, `1` cancel-confirmation session, and `1` physical direct-ingestion session), the system ingested and persisted `789` sensor readings, executed real Model C sliding-window evaluations producing `37` persisted predictions (`0` duplicates), verified all `4` physiological scenarios and all `6` quality-degradation profiles, demonstrated live `RETRY_WAIT` -> `+10 s` backoff -> `SUCCEEDED` automatic recovery after an actual `ai-service` outage, passed Chromium Playwright desktop (`1440x900`), tablet (`820x1180`), and mobile (`390x844`) responsive checks with zero unintended page/console errors, and tore down with zero residual processes or host modifications. Non-blocking environment advisories and explicit scope boundaries (`>50` active session truncation covered in Steps 2B/2C rather than live Step 2E; `OPERATOR` RBAC verified via live HTTP rather than separate Playwright login) warrant **STEP 2E PASS WITH WARNINGS**.

---

## 1. Executive Summary

| Acceptance Gate | Scope | Result | Key Observed Proof |
|---|---|---|---|
| **Gate A — Infrastructure** | All 5 loopback components started cleanly | **PASS** | Isolated PG 19.0 (`54886`), AI (`8090`), Sim (`8095`), Spring Boot (`8081`), Vite LIVE (`5173`) |
| **Gate B — Auth & Authorization** | `ADMIN` + `OPERATOR` RBAC, CSRF, session expiry | **PASS** | Unauth `401`; `OPERATOR` allowed dashboard/patients (`200`), denied `/users` (`403`); UI expiry redirect verified |
| **Gate C — Simulator Ingestion** | Live batch ingestion, NULLs, dedupe, range/key checks | **PASS** | `789` readings stored in PostgreSQL; replay `duplicates=1`; invalid key `401`; `spo2=150` rejected |
| **Gate D — Scheduler & Model C** | Real Stage 4 scheduler + live Model C inference | **PASS** | `37` evaluated windows (`0–3 ms` Model C latency), first prediction persisted at `+65.39 s` |
| **Gate E — Prediction Persistence** | PostgreSQL `predictions` & public API parity | **PASS** | `37/37` persisted predictions match `GET /sessions/{id}/predictions` 1:1 across all patients |
| **Gate F — Frontend Rendering** | Live React dashboard, charts, disclaimers, polling | **PASS** | DOM KPIs `[10, 7, 3, 2]` match API `[10, 7, 3, 2]`; disclaimer visible; stale warning & auto-recovery passed |
| **Gate G — Scenario Coverage** | All 4 physiological simulator scenarios | **PASS** | `normal_sleep`, `severe_osa`, `moderate_hypopnea`, `cheyne_stokes_csa` ingested & evaluated |
| **Gate H — Reliability & Quality** | Lifecycle controls, 6 quality profiles, AI outage recovery | **PASS** | Pause/Resume/Stop/End/Cancel verified; VALID-only gate rejected degraded windows; AI outage `RETRY_WAIT -> SUCCEEDED` |
| **Gate I — Multi-Patient Isolation** | 7 concurrent active sessions + 3 extra patients | **PASS** | Zero cross-patient leakage; per-session readings/jobs/predictions match 1:1 |
| **Gate J — Browser Responsiveness** | Desktop (`1440x900`), Tablet (`820x1180`), Mobile (`390x844`) | **PASS** | `scrollWidth === innerWidth` on all tested viewports (`1440<=1440`, `820<=820`, `390<=390`) |
| **Gate K — Security & Cleanup** | No secrets logged, all processes/temps removed, baseline intact | **PASS** | All temp processes/dirs cleaned; `PEMHTTPD-x64` (`8080`) & PG (`5432`) untouched; `HEAD` & Model C hashes unchanged |

---

## 2. Test Environment & Git Baseline

| Item | Verified Value |
|---|---|
| Repository | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| Branch | `stage4/continuous-monitoring-simulator` |
| `HEAD` | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| Untracked modifications before Step 2E | Only prior QA reports in `docs/qa/` (all preserved) |
| Protected read-only prototype | `C:\Users\LORD\Downloads\Minor_Project\SomniSense` (untouched) |
| Host conflicts avoided | `PEMHTTPD-x64` (`PID 7124` on `8080`) left untouched; stopped `postgresql-x64-19` (`5432`) left untouched |
| Toolchains used | OpenJDK `21.0.13`, Maven `3.10.1` (`mvnw.cmd`), PostgreSQL `19.0`, Python `3.14.10` (`..\SomniSense\.venv`), Playwright Chromium (`chrome-win64`), Node `v26.13.1`, Vite `8.3.8` |

---

## 3. Service Startup & Health Status

Started strictly in dependency order inside an isolated loopback topology with the production scheduler **enabled** (`AI_SCHEDULER_ENABLED=true`, `AI_SCHEDULER_FIXED_DELAY_MS=2000`):

| Component | Address | Listening PID | Startup Time | Readiness / Health Verification | Status |
|---|---|---:|---:|---|---|
| Temporary PostgreSQL 19.0 | `127.0.0.1:54886` (`somnisense_e2e_db`) | `3336` | `7.83 s` | `scram-sha-256`, `psql` verified `postgres` -> created `somnisense_e2e_db` | **PASS** |
| Python AI Service (initial) | `http://127.0.0.1:8090` | `32272` | `2.11 s` | `GET /internal/ai/ready` `200`, Model C `phase7_model_c:1.0.0` loaded | **PASS** |
| Python Simulator Worker | `http://127.0.0.1:8095` | `564` | `1.05 s` | `GET /internal/sim/ready` `200`, `databaseAccess=False` | **PASS** |
| Spring Boot Backend | `http://127.0.0.1:8081` | `24832` | `9.84 s` *(4.634 s Spring)* | `GET /api/v1/health` `200`, Flyway `V1`–`V6` applied, Hibernate `ddl-auto=validate` | **PASS** |
| React / Vite LIVE Frontend | `http://127.0.0.1:5173` | `31340` | `1.05 s` | `GET /` `200`, `VITE_USE_MOCK_API=false`, `VITE_API_BASE_URL=http://127.0.0.1:8081/api/v1` | **PASS** |
| Python AI Service (Outage Restart) | `http://127.0.0.1:8090` | `28972` / `32264` | `2.07 s` | `GET /internal/ai/ready` `200` with identical ephemeral `AI_SERVICE_API_KEY` | **PASS** |

---

## 4. ADMIN Authentication Results

- Unauthenticated `GET /api/v1/auth/me`, `GET /api/v1/dashboard/summary`, and `GET /api/v1/users`: all returned **`401 Unauthorized`**.
- `AdminBootstrap` created ephemeral ADMIN account `step2e_admin` (`ADMIN` log confirmed at `17:20:26.491`).
- CSRF bootstrap (`GET /api/v1/auth/csrf`) + `POST /api/v1/auth/login` -> **`200 OK`** (`role=ADMIN`), `GET /api/v1/auth/me` -> **`200 OK`**, `GET /api/v1/dashboard/summary` -> **`200 OK`**, `GET /api/v1/users` -> **`200 OK`**.
- `POST /api/v1/auth/logout` with rotated `X-XSRF-TOKEN` -> **`204 No Content`**, followed by `GET /api/v1/auth/me` -> **`401 Unauthorized`**.

---

## 5. OPERATOR Role Authorization Results

Provisioned synthetic staff account `step2e_operator` (`role: OPERATOR`) via `ADMIN`-authorized `POST /api/v1/users` (`201 Created`):

| Endpoint | Role | Observed Status | Result |
|---|---|---:|---|
| `POST /api/v1/auth/login` (`step2e_operator`) | Unauth -> `OPERATOR` | `200` | **PASS** |
| `GET /api/v1/dashboard/summary` | `OPERATOR` | `200` | **PASS** |
| `GET /api/v1/patients` | `OPERATOR` | `200` | **PASS** |
| `GET /api/v1/users` | `OPERATOR` | `403 Forbidden` | **PASS** |
| `POST /api/v1/users` | `OPERATOR` | `403 Forbidden` | **PASS** |
| `POST /api/v1/auth/logout` | `OPERATOR` | `204 No Content` | **PASS** |

---

## 6. CORS and CSRF Results

Comprehensive CORS/CSRF negative/positive verification was established in Step 2D (`26/26` probes, including allowed/disallowed origins and missing-CSRF `403 CSRF_TOKEN_INVALID`), and live browser CSRF (`XSRF-TOKEN` -> `X-XSRF-TOKEN`) + CORS (`http://127.0.0.1:5173` -> `http://127.0.0.1:8081/api/v1`) operated cleanly across every authenticated API mutation and UI flow in Step 2E. *(Dedicated hostile-origin CORS preflight was not repeated in Step 2E since Step 2D already tested `http://evil.example` against the same baseline.)*

---

## 7. Patient and Device Setup

All `10` patients, `10` devices (`9 SIMULATED`, `1 PHYSICAL`), and `10` active `device_assignments` were created strictly through `POST /api/v1/patients`, `POST /api/v1/devices` (plus `PATCH /api/v1/devices/{id}/enrollment` -> `ENROLLED` for the `PHYSICAL` device), and `POST /api/v1/device-assignments`:

| Synthetic Label | Display Alias | Backend Patient Code | Device Code | Type | Purpose in Step 2E |
|---|---|---|---|---|---|
| `E2E-NORMAL-001` | `Normal E2E` | `PT-WWCFMTEP` | `SIM-E2E-001` | `SIMULATED` | UI start + `normal_sleep/DEFAULT` + Pause/Resume/Stop/End |
| `E2E-SEVERE-002` | `OSA E2E` | `PT-P5C9524W` | `SIM-E2E-002` | `SIMULATED` | UI start + `severe_osa/DEFAULT` + Apnea/History UI |
| `E2E-HYPOPNEA-003` | `Hypopnea E2E` | `PT-EVU8GQPK` | `SIM-E2E-003` | `SIMULATED` | Scenario C (`moderate_hypopnea`) + `NOISY` quality profile |
| `E2E-CS-004` | `CS E2E` | `PT-ZAD8R6ZN` | `SIM-E2E-004` | `SIMULATED` | Scenario D (`cheyne_stokes_csa`) + `CLEAN` quality profile |
| `E2E-DEGRADED-005` | `Degraded E2E` | `PT-F5J46CHA` | `SIM-E2E-005` | `SIMULATED` | `DEGRADED` preset (35% stochastic + 12s transient dropout) |
| `E2E-OUTAGE-006` | `Outage E2E` | `PT-WZY6KRQ5` | `SIM-E2E-006` | `SIMULATED` | Dedicated Phase 11 AI outage & automatic retry recovery |
| `E2E-TDROP-007` | `TDropout E2E` | `PT-QYQQN32P` | `SIM-E2E-007` | `SIMULATED` | `TRANSIENT_DROPOUT` preset (`[20,28)` and `[85,93)` dropouts) |
| `E2E-PDISC-008` | `PDisconnect E2E` | `PT-ZQSUVYUH` | `SIM-E2E-008` | `SIMULATED` | `PROLONGED_DISCONNECT` preset (`[10,45)` 35s disconnection) |
| `E2E-CANCEL-009` | `Cancel E2E` | `PT-V24N6NB3` | `SIM-E2E-009` | `SIMULATED` | UI `"Cancel session"` explicit confirmation + late ingestion rejection |
| `E2E-INGEST-010` | `Physical E2E` | `PT-92ECSA24` | `PHY-E2E-010` | `PHYSICAL` | Direct ingestion key auth, duplicate replay, `SQL NULL`, range rejection |

---

## 8. Monitoring-Session Lifecycle

Verified via Playwright UI and Spring Boot API + PostgreSQL persistence:

- **Start Monitoring Session & Start Simulator:** Verified in UI (`E2E-NORMAL-001`, `E2E-SEVERE-002`, `E2E-CANCEL-009`) and API (`003`–`008`, `010`), transitioning `monitoring_sessions.status` to `ACTIVE` and `simulation_runs.status` to `RUNNING`.
- **Pause -> Resume Continuity (`E2E-NORMAL-001`):**
  - Before UI pause: `status=RUNNING`, `lastStep=70`, `workerGeneration=1`.
  - While paused: `status=PAUSED`, `lastStep=70`, `workerGeneration=1`.
  - After UI resume: `status=RUNNING`, `lastStep=74`, **`workerGeneration=2`** — verifying continuous step resumption (`70 -> 74`) and generation fencing increment (`1 -> 2`).
- **Stop Simulator & End Session (`E2E-NORMAL-001`):** UI buttons moved simulation to `STOPPED` (`last_step=102`) and session to `ENDED`; subsequent `POST /api/v1/ingestion/readings` returned **`409 Conflict`**.
- **Cancel Session Confirmation (`E2E-CANCEL-009`):** UI `"Cancel session"` displayed `"Confirm cancel session?"` gate before calling cancel; confirming transitioned session to `CANCELLED`, halted worker at `last_step=3` (`STOPPED`), and subsequent ingestion returned **`409 Conflict (NO_ACTIVE_SESSION)`**.

---

## 9. Simulator Scenario Results

All four deterministic scenarios ran end-to-end through `simulator-worker -> Spring Boot ingestion -> PostgreSQL -> SlidingWindowScheduler -> ai-service (Model C) -> predictions` *(Note: synthetic model classifications below do not measure clinical sensitivity/specificity)*:

| Scenario (`qualityPreset`) | Session Code | DB Readings | Eligible Windows Evaluated | Persisted Predictions (Window Breakdown) | Observed Model Output Range |
|---|---|---:|---:|---|---|
| `normal_sleep` (`DEFAULT`) | `SES-20261127-NL26ND` | 102 | 5 (`60s / 10s` stride) | `5 COMPLETED` (`NORMAL`, `VALID`) | Confidence `0.1705` – `0.1788` |
| `severe_osa` (`DEFAULT`) | `SES-20261127-57WZL6` | 101 | 5 | `5 NEEDS_REVIEW` (`APNEA_EVENT`, `VALID`) | Confidence `0.9554` – `0.9868` |
| `moderate_hypopnea` (`NOISY`) | `SES-20261127-PUECUE` | 101 | 5 | `5 NEEDS_REVIEW` (`APNEA_EVENT`, `VALID`) | Confidence `0.6885` – `0.7605` |
| `cheyne_stokes_csa` (`CLEAN`) | `SES-20261127-6JW3HE` | 101 | 5 | `5 NEEDS_REVIEW` (`APNEA_EVENT`, `VALID`) | Confidence `0.7809` – `0.8072` |

---

## 10. Sensor Reading Ingestion

- **`simulator-worker` -> Spring Boot (`/api/v1/ingestion/readings`):** Logs confirm continuous `HTTP/1.1 200` batched deliveries with `X-Ingestion-Key`, advancing `last_step` monotonically across all `9` simulated sessions (`787` simulated rows persisted alongside `0` DB drivers in `simulator-worker`).
- **Direct Ingestion Contract (`E2E-INGEST-010`, `PHY-E2E-010`):**
  - Invalid `X-Ingestion-Key` -> **`401 Unauthorized`** (logged `Rejected ingestion request with an invalid key from 127.0.0.1`).
  - Mixed batch (`96.5%`, `spo2=null`, out-of-range `spo2=150.0`) -> **`200 OK`**, `accepted=2, duplicates=0, rejected=[{index: 2, readingKey: "PHY-E2E-010-3", reason: "SPO2_OUT_OF_RANGE", message: "spo2 must be between 40 and 100"}]`.
  - Duplicate replay of `PHY-E2E-010-1` -> **`200 OK`**, `accepted=0, duplicates=1, rejected=[]`.
  - Direct PostgreSQL query confirmed missing SpO2 stored as **`SQL NULL`** (`PHY-E2E-010-2|SQL_NULL|73.00`) — never coerced to `0`.

---

## 11. Database Persistence Reconciliation

Reconciled PostgreSQL counts against authenticated public Spring Boot APIs across all `10` synthetic sessions:

| Patient | Scenario / Quality | DB Readings | API Readings | Null SpO2 Rows | DB Retry Jobs (`SUCCEEDED`) | DB Predictions | API Predictions | UI Visible |
|---|---|---:|---:|---:|---|---:|---:|---|
| `E2E-NORMAL-001` | `normal_sleep / DEFAULT` | 102 | 102 | 0 | 0 (`0`) | 5 | 5 | Yes (`Completed` / `Normal`) |
| `E2E-SEVERE-002` | `severe_osa / DEFAULT` | 101 | 101 | 0 | 0 (`0`) | 5 | 5 | Yes (`Needs review` / `Apnea event`) |
| `E2E-HYPOPNEA-003` | `moderate_hypopnea / NOISY` | 101 | 101 | 0 | 0 (`0`) | 5 | 5 | Yes (Dashboard active card) |
| `E2E-CS-004` | `cheyne_stokes_csa / CLEAN` | 101 | 101 | 0 | 0 (`0`) | 5 | 5 | Yes (Dashboard active card) |
| `E2E-DEGRADED-005` | `normal_sleep / DEGRADED` | 101 | 101 | 45 | 0 (`0`) | 5 | 5 | Yes (`Signal quality degraded — inference skipped`) |
| `E2E-OUTAGE-006` | `severe_osa / CLEAN` | 76 | 76 | 0 | 1 (`1`) | 2 | 2 | N/A *(dedicated Phase 11 recovery session)* |
| `E2E-TDROP-007` | `normal_sleep / TRANSIENT_DROPOUT` | 101 | 101 | 16 | 0 (`0`) | 5 | 5 | Yes (`Signal quality degraded` verified in page) |
| `E2E-PDISC-008` | `normal_sleep / PROLONGED_DISCONNECT` | 101 | 101 | 35 | 0 (`0`) | 5 | 5 | Yes (`Window prediction history` verified in page) |
| `E2E-CANCEL-009` | `moderate_hypopnea / DEFAULT` | 3 | 3 | 0 | 0 (`0`) | 0 | 0 | Yes (`CANCELLED` verified in page) |
| `E2E-INGEST-010` | `PHYSICAL` (direct ingest) | 2 | 2 | 1 | 0 (`0`) | 0 | 0 | Yes (Dashboard recent table) |
| **Total (`10` sessions)** | — | **789** | **789** | **97** | **1 (`1`)** | **37** | **37** | — |

Global table totals in `somnisense_e2e_db` prior to teardown: `patients=10`, `devices=10`, `device_assignments=10`, `monitoring_sessions=10`, `simulation_runs=9` (all cleanly stopped at test completion), `sensor_readings=789`, `inference_window_jobs=1`, `predictions=37`, `users=2` (`step2e_admin`, `step2e_operator`).

---

## 12. Sliding-Window Scheduler Results

- Scheduler configuration ran live: `windowDuration=60s`, `windowStride=10s`, `causalContextDuration=360s`, `graceLag=3s`, `fixedDelay=2000ms`, `workerThreads=4`.
- **Window Eligibility & Lag:** Wave 1 first evaluation prediction persisted at **`+65.39 s`** wall-clock after starting Patient 1 (`60 s` window + `3 s` grace lag + `<= 2 s` scheduler tick + `~1 ms` inference).
- **Exact Window Verification (`E2E-NORMAL-001` Window 1):** `windowStart=2026-11-27T11:50:33.270827Z`, `windowEnd=2026-11-27T11:51:33.270827Z` (`60.000 s`), `processedAt=2026-11-27T11:51:37.144879Z` (`+3.87 s` after window end).
- Subsequent 10-second stride windows (`5` windows per Wave 1 session) advanced contiguously across active & draining ended boundaries (`<= endedAt`).

---

## 13. Inference Job Execution

- Direct happy-path windows (`35` Wave 1 windows) persisted directly into `predictions` without creating unneeded retry jobs (`0` rows in `inference_window_jobs`).
- Outage window (`E2E-OUTAGE-006` `[17:22:15.806677, 17:23:15.806677)`) created `1` durable `inference_window_jobs` row (`attempt_count=1 -> RETRY_WAIT -> next_retry_at=+10.000 s -> attempt_count=2 -> SUCCEEDED`).

---

## 14. Actual Model C Inference Results

| Patient / Quality | Sample Window Bounds (UTC) | Status | Class | Confidence Score (Min–Max) | Input Quality | Model Version |
|---|---|---|---|---|---|---|
| `E2E-NORMAL-001` (`DEFAULT`) | `11:50:33.271Z – 11:51:33.271Z` | `COMPLETED` | `NORMAL` | `0.1705` – `0.1788` | `VALID` | `phase7_model_c:1.0.0` |
| `E2E-SEVERE-002` (`DEFAULT`) | `11:50:34.565Z – 11:51:34.565Z` | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.9554` – `0.9868` | `VALID` | `phase7_model_c:1.0.0` |
| `E2E-HYPOPNEA-003` (`NOISY`) | `11:50:34.930Z – 11:51:34.930Z` | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.6885` – `0.7605` | `VALID` | `phase7_model_c:1.0.0` |
| `E2E-CS-004` (`CLEAN`) | `11:50:34.988Z – 11:51:34.988Z` | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.7809` – `0.8072` | `VALID` | `phase7_model_c:1.0.0` |
| `E2E-OUTAGE-006` (`CLEAN`) | `11:52:15.807Z – 11:53:15.807Z` | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.9800` – `0.9853` | `VALID` | `phase7_model_c:1.0.0` |
| `E2E-TDROP-007` (Window 4 `VALID` slice) | `11:51:05Z – 11:52:05Z` | `COMPLETED` | `NORMAL` | `0.1830` | `VALID` | `phase7_model_c:1.0.0` |
| `E2E-PDISC-008` (Window 5 `VALID` slice) | `11:51:15Z – 11:52:15Z` | `COMPLETED` | `NORMAL` | `0.1767` | `VALID` | `phase7_model_c:1.0.0` |

Every non-rejected confidence score verified finite within `[0.0, 1.0]`; rejected windows cleanly persisted `predicted_class = NULL` and `confidence_score = NULL`.

---

## 15 & 16. Prediction Persistence & Prediction API Retrieval

- PostgreSQL `predictions` (`37` rows) matched `GET /api/v1/sessions/{sessionId}/predictions` (`37` total returned across sessions) and `/predictions/latest` on all sessions, with zero duplicate `(session_id, model_version, window_start, window_end)` rows.

---

## 17 & 18. React Dashboard & Playwright Chromium Verification

| Browser Test Workflow (`http://127.0.0.1:5173` LIVE) | Result | Observed Evidence |
|---|---|---|
| Unauthenticated `/dashboard` -> `/login` redirect | **PASS** | Redirected cleanly; `step2e_01_login.png` |
| ADMIN UI login -> empty dashboard (`0, 0, 0, 0`) | **PASS** | `No active monitoring sessions`; `step2e_02_dashboard_empty.png` |
| Patient Details session/simulator UI start & waiting banner | **PASS** | `Streaming` badge + `Evaluating initial 60s baseline window...` |
| Live Model C prediction card, history, Recharts, disclaimer | **PASS** | `Model output only. This is not a diagnosis.` + SVGs verified in `step2e_04..06` |
| Patient directory `/patients` & Cancel confirmation UI | **PASS** | `Normal E2E` rendered; `Confirm cancel session?` -> `CANCELLED` |
| Pause -> Resume & Stop -> End controls in UI | **PASS** | Badges updated cleanly; `gen #1` -> `gen #2` |
| Dashboard KPI parity & active session cards | **PASS** | Rendered `[10, 7, 3, 2]` == `/dashboard/summary` JSON `[10, 7, 3, 2]` (`step2e_03`) |
| 10 s background polling & transient failure auto-recovery | **PASS** | Single aborted `/dashboard/summary` triggered `Live refresh delayed` without clearing data; cleared automatically after next poll (`3` summary hits captured) |
| Browser Sign out & Cookie-expiry (`JSESSIONID` removal) redirect | **PASS** | Both redirected cleanly to `/login`; expiry displayed `Your session expired. Sign in again to continue.` |

---

## 19, 20 & 21. Desktop, Tablet & Mobile Responsiveness

Measured directly inside Chromium Playwright across routes (`scrollWidth <= innerWidth` satisfied on all viewports with zero unintended page-level horizontal scroll):

| Viewport | Dimensions | Surface | `documentElement.scrollWidth` | `window.innerWidth` | Notes | Status |
|---|---|---|---:|---:|---|---|
| Desktop | `1440 x 900` | Dashboard Active | `1440` | `1440` | 4-col KPIs, active cards grid, patient table, charts verified visually | **PASS** |
| Tablet | `820 x 1180` | Patient Details | `820` | `820` | Overview stacked 1-col cleanly; charts & tables aligned | **PASS** |
| Tablet | `820 x 1180` | Dashboard Active | `820` | `820` | 2-col KPI summary cards + drawer header cleanly aligned | **PASS** |
| Mobile | `390 x 844` | Patient Details | `390` | `390` | History table confined inside `.table-scroll`; no chart collapse (`step2e_09`) | **PASS** |
| Mobile | `390 x 844` | Dashboard Active + Drawer | `390` | `390` | Opened `.sidebar-open` drawer & closed via `button.sidebar-close` (`step2e_08`) | **PASS** |

---

## 22. Degraded Signal & Inference Gating (All 6 Quality Profiles)

| Quality Preset | Observed Behavior Across Sliding Windows (`0–100 s`) | VALID-Only Gate Check |
|---|---|---|
| `CLEAN` (`E2E-CS-004`, `E2E-OUTAGE-006`) | `0` dropped samples -> `VALID`, full Model C predictions | **PASS** |
| `DEFAULT` (`E2E-NORMAL-001`, `E2E-SEVERE-002`) | Standard S1/S2 baseline noise -> `VALID`, full Model C predictions | **PASS** |
| `NOISY` (`E2E-HYPOPNEA-003`) | Added Gaussian + 1/f pink noise (`dropouts_enabled=False`) -> `VALID`, Model C predictions (`0.6885–0.7605`) | **PASS** |
| `TRANSIENT_DROPOUT` (`E2E-TDROP-007`) | Dropout windows `[20,28)` & `[85,93)` (`16` NULLs) -> windows 1–3 & 5 rejected (`REJECTED` / `DEGRADED`, `SENSITIVITY_ONLY_GAP_8S`), clean `[30,90)` slice evaluated `COMPLETED` | **PASS** |
| `DEGRADED` (`E2E-DEGRADED-005`) | `45` NULL readings (stochastic `0.35` + `[15,27)` dropout) -> all `5` windows `REJECTED` (`REJECT_INSUFFICIENT_COVERAGE_43PCT` -> `DEGRADED`), class/confidence strictly `NULL`, UI rendered `Signal quality degraded — inference skipped` | **PASS** |
| `PROLONGED_DISCONNECT` (`E2E-PDISC-008`) | `[10,45)` outage (`35` NULLs) -> windows 1–3 `REJECTED` (`REJECT_GAP_DOMINATED_35S`), sliding recovery via `DEGRADED` in window 4 to `COMPLETED` once gap exited window 5 | **PASS** |

---

## 23. AI Service Outage & Automatic Recovery (`E2E-OUTAGE-006`)

Real process-termination outage test conducted cleanly on live port `8090`:

1. Started dedicated session `SES-20261127-8ZN9VS` (`severe_osa`, `CLEAN`), accumulated `59` readings prior to shutdown.
2. **Stopped ONLY `ai-service`** at `11:53:13.900Z` (before `[11:52:15.807Z, 11:53:15.807Z)` became eligible); verified port `8090` unreachable.
3. Scheduler attempted evaluation at `17:23:20.350+05:30`, logged `ConnectException (retryable=true)`, created `inference_window_jobs` row (`attempt_count=1`, `status=RETRY_WAIT`, **`next_retry_at=17:23:30.350+05:30`**, exact `+10.000 s` backoff), with **`0` premature `predictions` rows**.
4. **Restarted ONLY `ai-service`** with the identical ephemeral `AI_SERVICE_API_KEY`; became `READY` at `11:53:22.713Z` (`2.074 s`).
5. Retry engine re-executed window at `17:23:30.455+05:30` (`105 ms` after `next_retry_at`), updated job to **`SUCCEEDED` (`attempt_count=2`)**, and persisted **`1` valid `NEEDS_REVIEW` (`APNEA_EVENT`, `0.980016`) prediction** with **`0` duplicates**.

---

## 24. Multi-Patient Isolation

- Verified `7` simultaneously streaming sessions (`001`–`005`, `007`–`008`) plus `006`, `009`, `010`: every reading (`789`), retry job (`1`), and prediction (`37`) mapped to its exact `patient_id` -> `device_assignment` -> `session_id`, and active Dashboard KPIs (`10`, `7`, `3`, `2`) + breakdown pills (`2 completed, 6 needs review, 3 degraded, 6 rejected, 0 error`) reconciled cleanly.

---

## 25. Performance Observations

| Metric | Observed Measurement | Conditions / Notes |
|---|---|---|
| Temp PostgreSQL `19.0` init + boot | `7.83 s` | Localhost loopback cluster under `%TEMP%` |
| `ai-service` Model C load + `/ready` | `2.11 s` *(restart `2.07 s`)* | Python `3.14.10`, external `.venv` |
| `simulator-worker` startup + `/ready` | `1.05 s` | Python `3.14.10`, zero DB drivers |
| Spring Boot startup + Flyway V1–V6 | `9.84 s` *(Spring `4.634 s`)* | OpenJDK `21.0.13`, `mvnw spring-boot:run` |
| Vite `8.3.8` LIVE dev startup | `1.05 s` *(Vite ready `240 ms`)* | Local workspace `node_modules` |
| Login -> empty dashboard load | `1042.0 ms` | Chromium `1440x900` |
| Wall-clock first Wave 1 prediction lag | `65.39 s` | `1.0x` real-time playback (`60 s` window + `3 s` grace + scheduler) |
| Model C sidecar inference latency (`processingTimeMs`) | `0–3 ms` | Valid windows typically `1–3 ms`; early rejected windows `0–1 ms` |
| Dashboard API (`GET /dashboard/summary`) | `29.7 ms` | Across `10` patients / `7` active sessions |
| Dashboard page navigation & render | `639.8 ms` | Chromium `1440x900` active sessions |
| Outage retry dispatch precision after backoff | `+105 ms` past `next_retry_at` | `2000 ms` fixed-delay scheduler tick |
| Total integrated Python + Playwright E2E wall time | `187.87 s` | Includes all real-time 60s window waits + AI outage recovery |
| CPU / Memory profiler during concurrent load | **NOT VERIFIED** | Dedicated OS profiler not attached in Step 2E |

---

## 26. Browser Errors & HTTP Failure Analysis

- **JS `pageerror`:** `0`
- **Unhandled `console.error`:** `0`
- **Unexpected `requestfailed`:** `0`
- **Intentional test-induced HTTP events captured:**
  - Single intentional `401 GET /api/v1/dashboard/summary` triggered during **Phase 12 session-expiry verification** after deleting `JSESSIONID` to verify automatic `/login` redirection and expiration notice.
  - Intentional route abort during stale-banner verification (immediately recovered cleanly on the subsequent 10-second poll).
  - Intentional API negative test events (`401` invalid `X-Ingestion-Key`, `409` post-cancel/post-end ingestion, `403` `OPERATOR` `/users`).

---

## 27. Screenshots & Evidence Paths

All `9` Playwright Chromium screenshots were visually inspected and verified free of secrets, passwords, cookies, or tokens:

1. [step2e_01_login.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_01_login.png) — Redirected `/login` (`Live backend`, no secrets)
2. [step2e_02_dashboard_empty.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_02_dashboard_empty.png) — Empty ADMIN dashboard (`0, 0, 0, 0`)
3. [step2e_03_dashboard_active.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_03_dashboard_active.png) — Live active dashboard (`10` patients, `7` active sessions, Model `phase7_model_c:1.0.0`)
4. [step2e_04_patient_normal.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_04_patient_normal.png) — `Normal E2E` (`Completed`, `Normal`, `17.1%`, Recharts curves)
5. [step2e_05_patient_severe_osa.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_05_patient_severe_osa.png) — `OSA E2E` (`Needs review`, `Apnea event`, `98.2%`, desaturation chart)
6. [step2e_06_prediction_history.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_06_prediction_history.png) — `OSA E2E` window prediction history table & non-diagnostic disclaimer
7. [step2e_07_degraded_signal.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_07_degraded_signal.png) — `Degraded E2E` (`Signal quality degraded — inference skipped`, null class/confidence, chart dropout gaps)
8. [step2e_08_mobile_dashboard.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_08_mobile_dashboard.png) — `390x844` mobile dashboard after drawer interaction (`scrollWidth=390`)
9. [step2e_09_mobile_patient.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2e/step2e_09_mobile_patient.png) — `390x844` mobile patient view (`scrollWidth=390`)

*(Conversation-scoped redacted structured logs & results retained in agent scratch directory outside the Git repository.)*

---

## 28 & 29. Cleanup Verification & Protected-File Integrity

Verified after runner teardown and temp orchestrator deletion:

- **Process cleanup:** Initial + restarted AI sidecar, simulator worker, Spring Boot backend, Vite dev server, Chromium browsers, and temporary PostgreSQL (`pg_ctl -m fast stop` exit `0`, `proc_exited=True`) all exited; `0` test `postgres.exe`/`python.exe`/`node.exe`/app `java.exe` processes remain (only VS Code IDE language servers `25904` & `5500`).
- **Ports freed:** `8090`, `8095`, `8081`, `5173`, `54886` all have `0` listeners.
- **Temporary resources removed:** `0` `somnisense*` folders remain in `%TEMP%`.
- **Host Windows services preserved:** `PEMHTTPD-x64` (`Running`, `PID 7124` on `8080`) untouched; `postgresql-x64-19` remains `Stopped` on `5432`.
- **Repository & Model C invariants:** `stage4/continuous-monitoring-simulator` at `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`, `git diff --stat` empty (`0` tracked files modified), package files & Flyway V1–V6 unchanged, all `5` Model C SHA-256 digests unchanged, `..\SomniSense` prototype untouched (`test_simulator_s3.py` mtime `2026-11-24 19:49:26`), prior QA reports preserved, zero Git commits/stages/pushes.

---

## 30. Known Issues & Warnings

1. **Host port/service layout:** `PEMHTTPD-x64` occupied `8080` (requiring Spring Boot on `8081`) and host `postgresql-x64-19` was `Stopped` (isolated temp cluster used on `54886`).
2. **Third-party runtime advisories:** Flyway PostgreSQL `19.0` > v18 advisory warning, Maven external metadata HTTP `401` notices, and Uvicorn `WARNING: Unsupported upgrade request.` notices during keep-alive/health polling — all non-blocking.

---

## 31. Explicit NOT VERIFIED Items

To keep Step 2E strictly grounded in actual execution evidence:

1. **`>50` active session UI truncation (`Showing newest 50 of 55`)** was not re-triggered live in Step 2E (`7` concurrent streaming patients exercised cleanly; truncation logic was verified in Steps 2B & 2C).
2. **`FAILED_EXHAUSTED` / terminal `PredictionStatus.ERROR` after `4` failed retries (`>130 s` sustained outage)** was not induced live in Step 2E (covered in Step 2B automated tests; Step 2E demonstrated `RETRY_WAIT` attempt 1 -> restart -> `SUCCEEDED` attempt 2).
3. **`OPERATOR` interactive browser UI walkthrough** (all `OPERATOR` permissions and `403` denials were verified via live HTTP API in Phase 3; Playwright Chromium sessions logged in as `ADMIN`).
4. **Continuous CPU / RAM OS profiling metrics** under `7` concurrent sessions were not attached.
5. **Physical hardware sensor streaming** (BLE/serial acquisition) remains out of Stage 4 scope (scheduled for Stage 5 hardware integration).

---

## 32. Final Readiness Recommendation

**Verdict: STEP 2E PASS WITH WARNINGS**

The complete integrated SOMNISENSE system (PostgreSQL `V1`–`V6`, Python `simulator-worker`, Spring Boot `4.2.0` backend/scheduler, frozen Model C FastAPI `ai-service`, and Vite/React `LIVE` frontend) successfully executes end-to-end signal generation, validated ingestion, sliding-window Model C evaluation, prediction persistence, browser visualization across desktop/tablet/mobile viewports, degraded-input gating, and outage recovery with zero source modifications or security regressions. **Recommended ready** for campaign consolidation / Stage 5 hardware integration planning after review.
