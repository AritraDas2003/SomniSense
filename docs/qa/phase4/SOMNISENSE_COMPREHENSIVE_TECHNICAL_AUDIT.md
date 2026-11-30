# SOMNISENSE — Phase 4 Comprehensive Independent Technical Audit

| Audit Field | Verified Current Value |
|---|---|
| **Audit Phase** | Phase 4 — Read-Only Independent Technical, AI & Scientific Audit |
| **Audit Date** | 2026-11-29 |
| **Primary Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Read-Only Prototype** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense` *(verified untouched)* |
| **Git Branch / HEAD** | `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Working Tree Delta vs HEAD** | `30` modified tracked files (`1,559+ / 153-` lines) + `25+` untracked files/dirs from Phases 3A–3E *(uncommitted)* |
| **Overall Phase 4 Verdict** | **`PASS WITH LIMITATIONS`** |

---

## 1. Executive Summary

SOMNISENSE is architecturally well-structured as an event-driven multi-service screening prototype combining a React/Vite frontend, a Spring Boot 4.2.0 (`Java 21`) public API and PostgreSQL orchestrator, an internal FastAPI (`Python 3.14.10`) Model C inference + signal-quality sidecar, and a standalone HTTP-only simulator worker. Direct inspection of current source files, SQL migrations (`V1`–`V8`), serialized model binaries (`5/5` SHA-256 checksums intact), and fresh non-mutating test runs confirms that critical software-engineering fixes from Phases 3A, 3A.1, 3A.2, 3B, and 3C are genuinely implemented in code rather than merely claimed in prior documentation.

At the same time, direct audit reveals meaningful residual risks and evidence gaps that must be surfaced transparently in the MCA submission: (1) **clinical validation and calibration of frozen Model C remain unestablished** (`MESA_ACCESS_NOT_GRANTED`; UCDDB `N=25` exploratory pilot showed `ECE = 0.2226` / `0.1492` and high feature shift); (2) **`sensor_quality.py` (`phase3b_sqe:1.0.0`) leaves two implemented signals incomplete or unbranched** — `sign_reversal_rate` is computed without gating (`7.95%` UCDDB apnea-recovery rejection collision) and `joint_extended_freeze_seconds = 180` is unused; (3) **four 0-byte placeholder React pages (`AlertsPage.jsx`, `AnalyticsPage.jsx`, `LiveMonitoringPage.jsx`, `SessionsPage.jsx`) remain in `frontend/src/pages/`**, while `apiConfig.js` defaults `VITE_USE_MOCK_API` to `true` when omitted; (4) **the `204` PostgreSQL-dependent Spring Boot integration tests could not be executed** inside this read-only audit without spinning up PostgreSQL (`postgresql-x64-19` is protected); and (5) **no `120`-minute endurance soak (`7200s`) or physical BLE hardware test has occurred** (`180s` bounded soak reported historically).

---

## 2. Repository & Architecture Inventory

Direct workspace directory inspection verifies clean service separation across four runtime components plus isolated QA pipelines:

- **Backend API & Orchestrator (`backend/`, Spring Boot 4.2.0 / Java `21.0.13`):** Owns PostgreSQL schema via Flyway (`V1`–`V8`), session-cookie staff auth/CSRF (`SecurityConfig.java`), machine ingestion (`IngestionService.java`, `/api/v1/ingestion/**`), sliding-window scheduling (`SlidingWindowScheduler.java`), bounded retries/backfill (`InferenceJobService.java`, `BackfillCoverageReadiness.java`, `BackfillEligibilityPolicy.java`), and prediction storage (`Prediction.java`, `PredictionRepository.java`).
- **Internal AI Sidecar (`ai-service/`, FastAPI / Python `3.14.10`):** Owns SHA-256 verification of frozen `phase7_model_c:1.0.0` (`model_engine.py`, `config.py`), 1 Hz causal grid aggregation & 16-feature extraction (`signal_processing.py`), and Phase 3B signal integrity assessment (`sensor_quality.py`). Contains **zero** SQL/PostgreSQL drivers or persistence ownership (`VALID` architectural isolation).
- **Standalone Simulator Worker (`simulator-worker/`, FastAPI):** Generates deterministic `normal_sleep`, `severe_osa`, `moderate_hypopnea`, and `cheyne_stokes_csa` telemetry (`engine/`) and posts strictly via HTTP `X-Ingestion-Key` (`worker_manager.py::BackendIngestionClient`). Directly confirms `databaseAccess=False` in [main.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/simulator-worker/app/main.py#L97) and verified AST/dependency isolation test in `simulator-worker/tests/test_engine_s1_s3.py`.
- **Frontend Console (`frontend/`, React `19.3.1` + Vite `8.3.6` + Vitest `5.1.2`):** Consumes Spring Boot endpoints via cookie/CSRF `httpClient.js` (`DashboardPage.jsx`, `PatientDetailsPage.jsx`, `PatientsPage.jsx`, `DevicesPage.jsx`, `LoginPage.jsx`) with score formatting helpers in [predictionDisplay.js](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/frontend/src/lib/predictionDisplay.js).
- **Database Migrations (`backend/src/main/resources/db/migration/`):** `V1__baseline.sql` through `V8__phase3c_sensor_quality_metadata.sql` present and verified clean (`V1`–`V7` unmodified in `git diff`, `V8` additive nullable metadata).
- **Research & Pre-Hardware Suites (`scripts/qa/phase3d/`, `scripts/qa/phase3e/`):** Offline PhysioNet UCDDB exploratory scripts, offline MESA dry-run pipeline (`datasets/external/mesa` absent), and deterministic physical-protocol HTTP replay suite.
- **Dataset Isolation (`.gitignore`):** Lines 17–18 ignore `datasets/` cleanly; `datasets/external/mesa/` does not exist (`Test-Path` = `False`); UCDDB (`768.86 MB`) remains locally git-ignored per Phase 3D-B.

---

## 3. Verified Component Implementation

Direct inspection of source implementations confirms:

1. **Channel-Wise 1 Hz Aggregation ([signal_processing.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L117-L207)):** `build_1hz_causal_grid_with_metadata` sorts deterministically by `(measured_at, received_at, id, input_index)` and updates `spo2` and `heart_rate` independently in `_apply_channel_sample`. A `MISSING` sample on one channel never overwrites a sibling reading in the same 1-second bucket.
2. **Sensor Contract Alignment (`SensorDataContract` & `signal_processing.py`):** Java `IngestionService.java:75-78` and `SensorDataContract.java` enforce storage bounds (`SpO2 [40, 100]`, `HR [20, 250]`, rejecting `signalQuality != null`) while `classify_spo2_reading` / `classify_hr_reading` segregate `[40, 50)` SpO2 and `[20, 30) U (220, 250]` HR explicitly as `OUT_OF_MODEL_RANGE` instead of collapsing them into `MISSING`.
3. **Bounded Coverage-Ready Backfill (`Phase 3A.2`):** `IngestionService.java:292-331` registers a `TransactionSynchronization.afterCompletion(STATUS_COMMITTED)` hook for `PHYSICAL` devices only, calling `InferenceJobService.scheduleBackfillIfEligible(...)` (`REQUIRES_NEW`) which enforces:
   - Exact `180s` age cap (`DEFAULT_BACKFILL_MAX_AGE = 180s`)
   - Maximum `1` backfill re-evaluation (`DEFAULT_MAX_BACKFILL_REEVALUATIONS = 1`)
   - Canonical per-channel readiness (`>= 80%` valid buckets = `48/60` and `longestGap <= 5s` in `BackfillCoverageReadiness.java:25-26`)
   - Atomic CAS `UPDATE predictions ... WHERE id = :predictionId AND prediction_status = 'REJECTED' AND backfill_count < :maxBackfillReevaluations` (`PredictionRepository.java:88-111`), leaving `COMPLETED`, `NEEDS_REVIEW`, and `ERROR` rows untouched.
4. **Boundary-Safe Score Serialization (`model_engine.py:33-54` & `predictionDisplay.js:29-39`):** Model C classifies on unrounded `float64` (`>= 0.50 -> 1`). Backend `serialize_boundary_safe_score` clamps sub-threshold `NORMAL` values that would round up to `0.500000` down to `0.499999`, backed by `BigDecimal(7,6)` (`Prediction.java:44-45`), while frontend `formatConfidenceScore` never formats `< 0.50` as `50.0%`.

---

## 4. Integration & Architecture Invariants Audit

| Intended Architecture Rule | Verification Evidence | Status |
|---|---|---|
| React communicates only with Spring Boot | `apiConfig.js` targets `http://localhost:8080/api/v1`; zero direct links to `8090`, `8095`, or PostgreSQL | **VERIFIED** |
| Spring Boot owns public REST API & PostgreSQL | Spring Data JPA + JdbcTemplate + Flyway `V1`–`V8` solely in `backend/` | **VERIFIED** |
| FastAPI AI sidecar is stateless inference/SQE only | `ai-service/` has zero DB drivers/ORM; exposes `/internal/ai/*` via `X-Internal-AI-Key` (`hmac.compare_digest`, >=32 chars) | **VERIFIED** |
| Simulator worker has zero direct PostgreSQL access | `simulator-worker/` enforces `databaseAccess=False`, verified via AST/dependency test `test_simulator_worker_contains_no_database_or_ai_model_dependencies` | **VERIFIED** |
| Internal AI / Simulator secrets hidden from browser | Keys stored via `${AI_SERVICE_API_KEY:}` / `${SIM_WORKER_INTERNAL_KEY:}` server-side; `frontend/` never references `X-Internal-*` | **VERIFIED** |
| Auth, CSRF, CORS, & worker fencing preserved | `SecurityConfig.java` (`CookieCsrfTokenRepository`, `SameSite=Lax`, `ActiveUserCheckFilter`); `CorsConfig.java` explicit origins; `IngestionService.java:148-170` `FOR UPDATE` fencing + `STALE_WORKER_GENERATION` | **VERIFIED** |

---

## 5. Backend, Database & Sensor-Ingestion Audit

Direct inspection identifies clean concurrency guards alongside two nuanced design gaps:

- **Idempotency & Concurrency:** `sensor_readings` deduplication uses atomic `INSERT ... ON CONFLICT (device_id, reading_key) WHERE reading_key IS NOT NULL DO NOTHING` (`IngestionService.java:80-83`). `SlidingWindowScheduler.java:296-455` isolates per-session window execution via `ConcurrentHashMap<UUID, ReentrantLock>` while keeping HTTP calls to FastAPI strictly outside DB locks/transactions (`WindowEvaluationService.java:144-166`).
- **Finding (`AUD-005` — Baseline Buffer Backfill Blind Spot):** `PredictionRepository.findOverlappingForBackfillInspection` (`lines 77-86`) queries only windows where `p.windowEnd > :minMeasuredAt AND p.windowStart <= :maxMeasuredAt` (the 60s window). Late physical readings arriving for the **`300s` rolling baseline context (`[windowStart - 300s, windowStart)`)** do not trigger re-evaluation of subsequent `REJECTED` windows whose rolling baseline fell below `240` valid context samples. Conversely, if the window itself passed `VALID` (`48/60`) while context was empty (`< 240`), `extract_16_features` outputs `NaN` for `spo2_rolling_baseline` and `spo2_max_desaturation_depth`, triggering `SimpleImputer(median)` fallback inside Model C without recording a backfill opportunity.
- **Finding (`AUD-012` — Entity `@Immutable` Javadoc vs `V7` CAS Update):** `Prediction.java:19, 24` annotates the JPA entity `@Immutable` and states *"predictions are never mutated in place"*, whereas `V7` + `PredictionRepository.applyBoundedBackfillUpdate` natively update `REJECTED` rows once (`backfill_count + 1`, `revision + 1`). While JPA write suppression protects against accidental ORM mutation and `COMPLETED`/`NEEDS_REVIEW` remain invariant, the entity class Javadoc misstates the `REJECTED` lifecycle.

---

## 6. API, Security & Frontend Audit

- **Security Hygiene:** Zero hardcoded DB passwords, API keys, or secrets exist in tracked configs (`application.properties` externalizes `DB_PASSWORD`, `INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`). `IngestionSecurityConfig.java` keeps `/api/v1/ingestion/**` stateless with CSRF/CORS disabled and `ApiKeyAuthenticationFilter` active before `AnonymousAuthenticationFilter`.
- **Gateway-Level Ingestion Trust (`AUD-009`):** `X-Ingestion-Key` authenticates a shared trusted gateway rather than per-device cryptographic identity, and no Spring/bucket rate limiter protects `/api/v1/ingestion/**` against misbehaving edge devices on untrusted networks.
- **Frontend Empty Stubs (`AUD-004`):** `frontend/src/pages/` contains four **0-byte** unrouted files (`AlertsPage.jsx`, `AnalyticsPage.jsx`, `LiveMonitoringPage.jsx`, `SessionsPage.jsx`). Furthermore, `router.jsx` lacks any frontend route for `/api/v1/users/**` (`ADMIN` user management), and [apiConfig.js](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/frontend/src/services/api/apiConfig.js#L1-L3) sets `export const useMockApi = configuredMockMode === undefined || configuredMockMode === 'true'`, meaning a production build executed without explicit `VITE_USE_MOCK_API=false` silently ships mock data.
- **Frontend Clinical Non-Diagnostic Wording:** Verified directly in `predictionDisplay.js:1-4`, `DashboardPage.jsx`, and `PatientDetailsPage.jsx:113, 126, 147, 169`: UI displays `"Model score (uncalibrated). This value is not a calibrated probability of sleep apnea and is not a diagnosis."` and `"Model output only. This is not a diagnosis."` consistently (`PatientDetailsPage.test.jsx` passed). Minor wording note: `StatusBadge.jsx:29` displays `APNEA_EVENT` as `"Apnea event"` alongside banner `"Possible apnea event — review"`, which could be softened slightly to `"Possible apnea event"` in future UI polish.

---

## 7. Simulator & Package Structure Audit

- `simulator-worker` (`worker_manager.py`, `engine/core.py`) implements seeded physiology generation (`S1`–`S3`), `worker_generation` fencing, lease expiration shutdown when backend is unreachable, and ordered bounded batching without touching Postgres (`10/10` tests passed).
- **Namespace Collision (`AUD-010`):** Both `ai-service/app` and `simulator-worker/app` declare top-level package `app`. Running Phase 3D (`ai-service`) and Phase 3E (`simulator-worker`) pytest suites together in one Python process fails collection (`ModuleNotFoundError: No module named 'app.engine'`).

---

## 8. Directly Executed Test Reproducibility Results (Phase 4)

Every safe test suite was executed fresh in Phase 4 without modifying source files, frozen models, or host services:

| Suite / Command | Working Dir | Runtime | Passed / Failed / Skipped | Duration | Exit Code | Notes |
|---|---|---|---|---:|---:|---|
| `python.exe -m pytest ai-service/tests -v` | Repo root | Python `3.14.10` | **20 / 0 / 0** | `3.10 s` | `0` | `1` Starlette `httpx2` warning |
| `python.exe -m pytest tests -v` | `simulator-worker/` | Python `3.14.10` | **10 / 0 / 0** | `4.88 s` | `0` | `1` Starlette `httpx2` warning |
| `python.exe -m pytest scripts/qa/phase3d/mesa/test_phase3d_c_mesa_pipeline.py scripts/qa/phase3d/test_phase3d_ucddb_pipeline.py -v` | Repo root | Python `3.14.10` | **10 / 0 / 0** | `2.25 s` | `0` | `6` MESA dry-run/fixture + `4` UCDDB unit tests |
| `python.exe -m pytest scripts/qa/phase3e/test_phase3e_adapter_and_replay.py -v` | Repo root | Python `3.14.10` | **3 / 0 / 0** | `0.20 s` | `0` | Requires separate process from `ai-service` (`app` collision); fails (`Collection Error`) if invoked in same pytest process |
| `npm test` (`vitest run`) | `frontend/` | Node `v26.13.1` | **12 / 0 / 0** | `3.52 s` | `0` | `5` Vitest files |
| `npm run lint` (`eslint .`) | `frontend/` | Node `v26.13.1` | **0 errors** | `< 2 s` | `0` | Full frontend tree |
| `npx vite build --outDir $env:TEMP\somnisense_p4_dist` | `frontend/` | Vite `8.3.8` | **Pass** | `788 ms` | `0` | Built cleanly into `%TEMP%` without touching `frontend/dist` |
| `.\mvnw.cmd test "-Dtest=AiSidecarClientRetryTest,DeviceUnitTest,PatientCodeTest,BackfillCoverageReadinessAndPolicyTest,AdminBootstrapTest"` | `backend/` | Java `21.0.13` | **17 / 0 / 0** | `9.997 s` | `0` | Pure non-DB unit test subset |
| Remaining `@SpringBootTest` Postgres Suite (`28` classes / `~204` tests) | `backend/` | — | **`NOT EXECUTED`** | — | — | Requires live `somnisense_test_db` PostgreSQL instance; host `postgresql-x64-19` protected & untouched (`221/221` previously reported historically in Phase 3A.2/3E) |

---

## 9. Performance & Endurance Evidence Review

Historical QA documents report direct Model C latency (`0.557 ms` mean), `ModelCEngine` `360s` call latency (`12.87 ms` mean), `O(1)` query counts (`3` SQL statements for backfill readiness across `1..50` sessions), a `907.66 s` Step 2G soak, and a `180 s` (`195.22 s` wall) Phase 3E `PHYSICAL` soak (`1,800` frames, `0` deadlocks). **Direct Phase 4 audit flags two unverified performance boundaries:**
1. **`7200 s` (120-Minute) Continuous Endurance `NOT VERIFIED`:** Explicitly recorded `full120MinVerified = false` in `SOMNISENSE_PHASE_3E_STABILITY_SOAK_REPORT.md:9-10`.
2. **Child Process Telemetry Limitation:** Historical `run_phase3e_live.ps1` measured `cmd.exe` launcher processes (`~7.5 MB` / `~10.7 MB`) rather than underlying `java.exe` JVM heap/GC and Python `uvicorn` worker RSS trajectories, leaving long-duration memory-leak checks incomplete.

---

## 10. Unified Issue Register (Workstreams A, D, E, F, G, H)

*(AI Model C and Sensor Quality Engine issues are included in summary here and detailed further in Reports 2 and 3.)*

| ID | Status | Severity | Component | Summary & Evidence | Action / Data Required |
|---|---|---|---|---|---|
| `AUD-001` | `UNRESOLVED` | **HIGH** | AI / `sensor_quality.py` | Rapid post-apnea resaturation triggers `EXCESSIVE_SIGNAL_NOISE` / `POSSIBLE_MOTION_ARTIFACT` / `SENSOR_DRIFT_SUSPECTED`; `sign_reversal_rate` computed (`line 177`) but never branched (`7.95%` UCDDB positive blocking, `34.13%` `APNEA-M`) | Separate oscillatory noise from smooth recovery morphology; requires real labelled PSG data (MESA) for threshold calibration |
| `AUD-002` | `UNRESOLVED` | **HIGH** | AI / `sensor_quality.py` | `joint_extended_freeze_seconds = 180` (`line 43`) is dead configuration; `ctx_spo2_stats`/`ctx_hr_stats` never checked in `_assess_flatline_and_joint_freeze`; benign `360s` flatlines & calm-sibling `>=93%` SpO2 freezes pass as `TRUSTWORTHY` | Wire extended context freeze check; no clinical data needed for basic freeze guard |
| `AUD-003` | `UNRESOLVED` | **HIGH** | ML / Validation | Zero confirmatory external validation (`MESA_ACCESS_NOT_GRANTED`) & uncalibrated logistic scores (`UCDDB ECE = 0.2226 / 0.1492`, `hr_sampled_rmssd PSI = 2.6545`) | Complete NSRR DUA (`MESA`), run confirmatory script; external PSG dataset required |
| `AUD-004` | `UNRESOLVED` | **MEDIUM** | Frontend (`pages/`, `apiConfig.js`) | Four `0`-byte unused page files; no `/users` admin UI route; `useMockApi` defaults to `true` when `VITE_USE_MOCK_API` is unset | Remove unused 0-byte files, document/fail-safe live build flag (`P1` pre-submission) |
| `AUD-005` | `UNRESOLVED` | **MEDIUM** | Backend Backfill (`PredictionRepository.java:77`) | `findOverlappingForBackfillInspection` only checks 60s `[windowStart, windowEnd)`, missing late arrivals in the `300s` baseline buffer; >`180s` dropouts stay permanently `REJECTED` | Expand inspection or explicitly document `300s` warmup exclusion as expected contract limitation |
| `AUD-006` | `UNRESOLVED` | **MEDIUM** | AI Features (`signal_processing.py:447,484`) | Unscaled `spo2_time_below_90/95` seconds bias partial (`48/60`) windows downward; `hr_slope` mixes `cov(ddof=1)/var(ddof=0)` (`N/(N-1)` inflation inherited from training `feature_extractor.py`) | Preserve for v1.0.0 train/inference parity; fix cleanly in future v2.0.0 retraining |
| `AUD-007` | `MITIGATED` | **MEDIUM** | Performance / QA (`run_phase3e_live.ps1`) | Bounded `180 s` soak passed historically, but `120`-min (`7200 s`) soak is `NOT VERIFIED` and process RSS telemetry sampled outer `cmd.exe` wrappers instead of Java/Python PIDs | Fix PID tracking and run `>= 30–120` min soak cleanly |
| `AUD-008` | `MITIGATED` | **MEDIUM** | Clinical Scope (`PHASE7_GATE2`) | Model C requires sleep-stage gating (`is_full_sleep_window`); raw R-R `ECG HR` fails `6.14%` calm NREM SQE and collapses `@0.50` specificity (`0.8386 -> 0.6765`) on UCDDB | Retain non-diagnostic bedtime screening scope; requires wake classifier / real hardware study for standalone wearables |
| `AUD-009` | `MITIGATED` | **MEDIUM** | Security (`IngestionSecurityConfig.java`) | Static shared `X-Ingestion-Key` without per-device identity or ingestion rate limiting | Acceptable for trusted local gateway; add per-device TLS/tokens & rate limiting pre-WAN/hardware (`P2/P3`) |
| `AUD-010` | `MITIGATED` | **MEDIUM** | Repo Hygiene (`ai-service/app` vs `simulator-worker/app`, Git) | Top-level `app` namespace collision breaks combined pytest runs; `30` modified & `25+` untracked files uncommitted on branch | Commit cohesive Phase 3A–3C–3E baseline when authorized; optionally namespace packages (`P1/P2`) |
| `AUD-011` | `FIXED` | **HIGH** | AI & Backend (`signal_processing.py`, `IngestionService`) | Partial-null bucket wiping (`C1/C2`), range mismatch `[40,50)`/`[20,30)` (`B9`), boundary rounding parity `0.499999` vs `0.500000` (`B10`), and fragmented 4-batch backfill (`Phase 3A.2`) fixed and verified by code & passing suites | None (regression-tested) |
| `AUD-012` | `MITIGATED` | **LOW** | Backend Entity Docs (`Prediction.java:19,24`) | `@Immutable` entity Javadoc says *"never mutated in place"* while `V7` native CAS SQL intentionally updates `REJECTED` rows once (`backfill_count < 1`) | Clarify Javadoc in next maintenance cleanup (`P2`) |
| `AUD-013` | `UNVERIFIED` | **MEDIUM** | QA / Hardware / DB Suite | `204` Postgres Spring Boot integration tests not executed in Phase 4; `0` physical BLE oximeter devices tested | Re-run full `mvnw.cmd test` on isolated `%TEMP%` Postgres pre-submission (`P1`); hardware tests require physical device (`P3`) |

---

## 11. Overall System-Readiness Assessment

- **Academic MCA Software & Architecture Submission:** **Strong & Defensible (with minor `P1` hygiene cleanup)** — multi-service architecture, DB concurrency, bounded backfill, boundary-safe scoring, and test breadth are substantially beyond typical academic prototypes.
- **Independent Clinical / Hardware Deployment Readiness:** **NOT READY** — awaits real `1 Hz` confirmatory PSG validation (`MESA`), `SQE` recovery tuning, `120`-minute soak confirmation, per-device gateway security, and physical BLE oximeter trials.
