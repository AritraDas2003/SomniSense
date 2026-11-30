# SOMNISENSE — Complete System Validation Campaign
## Step 1: Pre-Test Inspection and System Readiness Audit

**Audit Date:** 2026-11-27  
**Repository:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`  
**Target Baseline:** `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`  
**Audit Mode:** Strictly **READ-ONLY** (no source, model, database, service, or Git mutations executed).  
**Step 1 Readiness Verdict:** **PASS WITH WARNINGS** — Repository, Model C artifacts, dependencies, and test harnesses are ready for Step 2 validation using an isolated `%TEMP%` PostgreSQL 19 cluster and alternate backend port `8081` (due to `httpd.exe` occupying `8080`). No tests were executed in Step 1 (`NOT VERIFIED` for live Step 2 campaign execution).

---

## 1. Executive Summary

- **Repository Integrity (`PASS`):** Local branch `stage4/continuous-monitoring-simulator` at `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` matches both fetched remotes (`origin` and `personal`) with a completely clean working tree prior to writing this audit report.
- **Model C Integrity (`PASS`):** All five frozen artifacts in `ai-service/artifacts/model_c/` match expected SHA-256 digests verbatim; schema and validation loader enforce the 16-predictor causal pipeline and `VALID`-only inference gate.
- **Runtimes & Dependencies (`PASS` with `WARNING`):** Java `21.0.13`, Apache Maven `3.10.1`, Node `v26.13.1`, npm `11.20.0`, PostgreSQL `19.0`, and external `.venv` Python `3.14.10` (`fastapi==0.163.1`, `scikit-learn==1.9.1`, `pytest==9.1.1`, `playwright==1.65.2`) match requirements. **`WARNING`:** system Python (`C:\Python315`, `Python312`) only has `pip`; QA scripts must target `C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe`.
- **Port & Configuration Readiness (`WARNING`):** Port `8080` is occupied by `httpd.exe` (`PID 7224`), `5432` is running host `postgresql-x64-19` (`PID 13740`), and no `.env` files exist in any service directory. Step 2 live E2E must bind Spring Boot to `127.0.0.1:8081` (leaving `8080` and `5432` untouched) and provision ephemeral isolated PostgreSQL 19 clusters in `%TEMP%`.
- **Step 2 Readiness Verdict (`PASS`):** Ready to proceed cleanly into isolated Step 2 validation upon authorization.

---

## 2. Repository Integrity

| Check | Verified Observation | Status |
|---|---|---|
| Current Branch | `stage4/continuous-monitoring-simulator` | **PASS** |
| Local `HEAD` | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` | **PASS** |
| `origin` Remote | `https://github.com/AritraDas2003/SomniSense.git` -> `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` | **PASS** |
| `personal` Remote | `https://github.com/lordsins000/SomniSense.git` -> `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` | **PASS** |
| Working Tree (pre-report) | Empty `git status --short --untracked-files=all`; zero uncommitted or untracked files | **PASS** |
| Recent Stage 4 Commits | `63c0b30` (4D docs/QA/E2E), `a1c396d` (4D frontend), `60cd503` (4D backend), `422a0ba` (4C docs), `d800830` (4C sim), `5db5ab1` (4B docs) | **PASS** |

---

## 3. Architecture Inventory

### 3.1 Spring Boot Backend (`backend/`, Spring Boot `4.2.0`, Java `21`)
- **Entry Point:** [BackendApplication.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/BackendApplication.java)
- **Controllers (9):**
  - `HealthController` (`/api/v1/health`), `AuthController` (`/api/v1/auth/{csrf,login,logout,me}`), `UserController` (`/api/v1/users/**`)
  - `PatientController` (`/api/v1/patients/**`), `DeviceController` (`/api/v1/devices/**`), `AssignmentController` (`/api/v1/device-assignments/**`)
  - `SessionController` (`/api/v1/sessions/**`), `ReadingController` (`/api/v1/sessions/{id}/readings/**`), `IngestionController` (`/api/v1/ingestion/readings`)
  - `PredictionController` (`/api/v1/sessions/{id}/predictions/**`), `SimulationController` (`/api/v1/sessions/{id}/simulation/**`), `DashboardController` (`/api/v1/dashboard/summary`)
- **Core Stage 3–4 Services:**
  - `DashboardService` (single CTE scalar query + batch lookups, `@Transactional(readOnly = true)`)
  - `SlidingWindowScheduler` & `AiSchedulingConfiguration` (cron/fixed-delay `60s` window / `10s` stride / `360s` causal context orchestrator)
  - `WindowEvaluationService` & `AiSidecarClient` (`X-Internal-AI-Key` caller outside DB transactions)
  - `InferenceJobService` (`inference_window_jobs` `MAX_ATTEMPTS = 4` bounded backoff `10s, 30s, 90s` + atomic `TransactionTemplate` persistence)
  - `SimulationLifecycleService`, `SimulationWorkerClient`, `IngestionService` (worker-generation fencing + lease tracking), `SessionService`, `PatientService`, `ConnectivityPolicy`
- **Repositories & Entities:** 12 JPA repositories (`Patient`, `PatientContact`, `PatientMedicalDetails`, `Device`, `DeviceAssignment`, `MonitoringSession`, `SensorReading`, `Prediction`, `InferenceWindowJob`, `SimulationRun`, `User`, `AuditLog`).
- **Flyway Migrations (`V1`–`V6`, `ddl-auto=validate`):**
  - `V1__baseline.sql`, `V2__device_assignment_active_uniqueness.sql`, `V3__monitoring_session_active_uniqueness.sql`, `V4__sensor_reading_indexes.sql`, `V5__predictions_indexes_and_simulator_runs.sql`, `V6__inference_jobs_and_simulation_leases.sql`.
- **Security Layer:**
  - `SecurityConfig` (`@Order(2)`): HTTP session (`JSESSIONID`, `HttpOnly=true`, `SameSite=Lax`), `CookieCsrfTokenRepository.withHttpOnlyFalse()` (`XSRF-TOKEN` / `X-XSRF-TOKEN`), `CsrfCookieFilter`, `ActiveUserCheckFilter`, `CorsConfig` (`/api/**`, strict origin list, credentials enabled).
  - `IngestionSecurityConfig` (`@Order(1)`): `/api/v1/ingestion/**` stateless `X-Ingestion-Key` filter (`ApiKeyAuthenticationFilter`).

### 3.2 Python AI Sidecar (`ai-service/`, FastAPI `0.163.1`)
- **Entry Point:** [ai-service/app/main.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/main.py) (`uvicorn app.main:app`, default `127.0.0.1:8090`)
- **Core Modules:**
  - `config.py`: `Settings` (`AI_SERVICE_API_KEY` >= 32 chars, `EXPECTED_MODEL_SHA256`, `EXPECTED_SCHEMA_SHA256`, `MODEL_VERSION_CONTRACT = phase7_model_c:1.0.0`)
  - `model_engine.py`: `ModelCEngine` loads frozen artifacts with SHA-256 startup verification and `VALID`-only inference gating
  - `signal_processing.py`: `[50.0, 100.0]` SpO2 & `[30.0, 220.0]` HR sanitization, 1 Hz causal grid alignment (`360s` context, `60s` window, `300s` rolling baseline), 5-level quality classification, exact 16-predictor extraction
  - `schemas.py`: Pydantic request/response validation (`EvaluateWindowRequest`, `EvaluateWindowResponse`)
  - Endpoints: `/internal/ai/health`, `/internal/ai/ready`, `POST /internal/ai/evaluate-window` (`X-Internal-AI-Key`, `hmac.compare_digest`, `X-Correlation-Id`)

### 3.3 Standalone Simulator Worker (`simulator-worker/`, FastAPI `0.163.1`)
- **Entry Point:** [simulator-worker/app/main.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/simulator-worker/app/main.py) (`uvicorn app.main:app`, default `127.0.0.1:8095`)
- **Core Modules:**
  - `engine/rng.py`, `scenarios.py` (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`), `physiology.py` (251-sample transit delay buffer + autonomic HR coupling), `degradation.py` (`CLEAN`, `DEFAULT`, `NOISY`, `TRANSIENT_DROPOUT`, `DEGRADED`, `PROLONGED_DISCONNECT`), `core.py` (`fast_forward_before_step` deterministic resume)
  - `worker_manager.py`: async task registry, batch buffer (`SIM_BATCH_SIZE`), `POST /api/v1/ingestion/readings` (`X-Ingestion-Key`), immediate `FENCED_STOPPED` halt on `401`/`403`/`404`/`409` or lease expiration, exponential backoff on `429`/`5xx`, zero DB drivers or Model C imports
  - Endpoints: `/internal/sim/health` (`databaseAccess: false`), `/internal/sim/ready`, `/internal/sim/{start,resume,pause,stop,status}` (`X-Internal-Sim-Key`)

### 3.4 React Frontend (`frontend/`, React `19.3.1`, Vite `8.3.6`)
- **Entry & Routing:** `src/main.jsx`, `src/app/router.jsx`, `src/app/store.js`, `src/app/SessionExpiryListener.jsx`, `src/components/layout/AppLayout.jsx`
- **Pages:** `DashboardPage.jsx` (`10s` polling when `activeSessions > 0`, KPIs, active session grid, truncation banner, `PatientsTable`), `PatientsPage.jsx`, `AddPatientPage.jsx`, `PatientDetailsPage.jsx` (SpO2/HR charts, latest prediction card, 20-window history table, non-diagnostic notice, session start/end/cancel & simulator scenario/seed controls, `10s` active polling), `DevicesPage.jsx`, `LoginPage.jsx`
- **Services & UI:** `services/api/httpClient.js` (Axios `withCredentials: true`, `XSRF-TOKEN` -> `X-XSRF-TOKEN`), `dashboardService.js`, `patientService.js`, `deviceService.js`, `authService.js`, `StatusBadge.jsx`
- **Test & E2E Tooling:** `frontend/vite.config.js` (Vitest `jsdom`, `setupTests.js`), 4 Vitest suites (`src/test/*`), `scripts/qa/{run_stage2_backend_tests.ps1,run_stage4d_e2e.ps1,stage4d_full_stack_e2e.py}`

---

## 4. Runtime and Dependency Status

| Component | Detected Version / Location | Status | Notes |
|---|---|---|---|
| **Java** | Eclipse Adoptium OpenJDK `21.0.13+9-LTS` | **PASS** | Matches `pom.xml` `<java.version>21</java.version>` |
| **Maven Wrapper** | Apache Maven `3.10.1` (`backend/mvnw.cmd`) | **PASS** | Note: sandboxed execution cannot lock `~/.m2/repository/.locks`; run Maven outside sandbox or via QA scripts |
| **PostgreSQL** | `psql (PostgreSQL) 19.0` (`initdb.exe`, `pg_ctl.exe`, `psql.exe` on PATH) | **PASS** | Isolated `%TEMP%` instances supported natively |
| **Node.js / npm** | Node `v26.13.1`, npm `11.20.0` | **PASS** | Vite `8.3.6`, React `19.3.1`, Vitest `5.1.2`, RTL `16.3.3` installed in `frontend/node_modules` |
| **Python Target `.venv`** | Python `3.14.10` at `C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe` | **PASS** | Contains `fastapi 0.163.1`, `uvicorn 0.54.0`, `pydantic 2.14.3`, `scikit-learn 1.9.1`, `joblib 1.6.0`, `numpy 2.5.3`, `pandas 3.0.5`, `scipy 1.18.1`, `httpx 0.28.1`, `pytest 9.1.1`, `playwright 1.65.2` |
| **System `python.exe`** | `C:\Python315\python.exe` & `Python312\python.exe` | **WARNING** | Contain only `pip`; must **not** be used for pytest/uvicorn/Playwright runs |

---

## 5. Port and Service Availability

| Port / Process | Current Observation | Status | Impact / Action for Step 2 |
|---|---|---|---|
| `5432` (`postgresql-x64-19`) | Running (`PID 13740`, Manual start) | **PASS / DO NOT TOUCH** | Host PostgreSQL left completely untouched; Step 2 creates temporary `%TEMP%` clusters on dynamic `127.0.0.1` ports |
| `8080` (`httpd.exe`) | Occupied (`0.0.0.0:8080`, `PID 7224`) | **WARNING** | Default Spring Boot port `8080` is occupied by Apache; Step 2 backend must set `SERVER_PORT=8081` |
| `8081`, `8090`, `8095`, `5173` | All 4 ports free (`0` listeners) | **PASS** | Available for Spring Boot (`8081`), `ai-service` (`8090`), `simulator-worker` (`8095`), Vite (`5173`) |
| `PID 26996`, `29464` (`java.exe`) | VS Code RedHat Java JRE `25.0.4.1` IDE language servers | **PASS** | Expected IDE background processes; leave running |
| Existing `uvicorn` / `node` app servers | None running | **PASS** | Clean starting slate |

---

## 6. Configuration Readiness

- **Secrets Presence:** `backend/.env=False`, `ai-service/.env=False`, `simulator-worker/.env=False`, `frontend/.env=False` (**no plaintext secrets on disk**).
- **Backend Configuration (`backend/src/main/resources/application.properties`):**
  - Server & DB: `SERVER_PORT` (default `8080`, override `8081`), `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, Flyway `validate` (`spring.jpa.hibernate.ddl-auto=validate`), `spring.flyway.clean-disabled=true`.
  - Auth/CORS/CSRF: Session cookie (`SESSION_TIMEOUT=60m`, `HttpOnly`, `SameSite=Lax`), `CORS_ALLOWED_ORIGINS` (`http://localhost:5173,http://127.0.0.1:5173`), bootstrap admin (`SOMNISENSE_ADMIN_USERNAME`, `SOMNISENSE_ADMIN_EMAIL`, `SOMNISENSE_ADMIN_PASSWORD`), `INGESTION_API_KEY` (`>= 32` chars).
  - AI & Scheduler: `AI_SERVICE_BASE_URL` (`http://127.0.0.1:8090`), `AI_SERVICE_API_KEY` (`>= 32` chars), `AI_SCHEDULER_ENABLED` (`true` runtime, `false` in `application-test.properties`), `window-duration=60s`, `window-stride=10s`, `causal-context-duration=360s`, `grace-lag=3s`.
  - Simulator Worker: `SIM_WORKER_BASE_URL` (`http://127.0.0.1:8095`), `SIM_WORKER_INTERNAL_KEY` (`>= 32` chars), `SIM_INGESTION_BASE_URL` (`http://127.0.0.1:8081` for live E2E).
- **Test Profile (`application-test.properties`):** Targets `TEST_DB_URL` (`somnisense_test_db`), disables bootstrap admin and scheduled background ticks (`somnisense.ai.scheduler.enabled=false`), and supplies fixed test keys.

---

## 7. Model C Integrity Results

| Artifact | Verified SHA-256 Digest | Expected SHA-256 Match |
|---|---|---|
| `feature_schema.json` | `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7` | **PASS** |
| `inference.py` | `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB` | **PASS** |
| `model_c_pipeline.joblib` | `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA` | **PASS** |
| `model_manifest.json` | `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418` | **PASS** |
| `model_metadata.json` | `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714` | **PASS** |

- **Documented Feature Schema & Input Contract (`feature_schema.json`, `model_metadata.json`, `signal_processing.py`):**
  - Model: `phase7_model_c:1.0.0` (`SimpleImputer(median)` -> `StandardScaler` -> `LogisticRegression(l2, C=1.0, solver=lbfgs)`).
  - Exact 16-predictor order (`non-nullable` except rolling baseline/desaturation depth on cold windows):
    `spo2_mean`, `spo2_min`, `spo2_max`, `spo2_std`, `spo2_rolling_baseline`, `spo2_max_desaturation_depth`, `spo2_time_below_90`, `spo2_time_below_95`, `hr_mean`, `hr_min`, `hr_max`, `hr_std`, `hr_range`, `hr_slope`, `hr_sampled_rmssd`, `hr_mean_absolute_diff`.
  - Sanitization & Window Rules: `60s` evaluation window within `360s` causal context bucketed to 1 Hz; SpO2 outside `[50.0, 100.0]` and HR outside `[30.0, 220.0]` coerced to `None`; `ModelCEngine` refuses `predict_proba` unless window passes `VALID` quality gate.

---

## 8. Existing Test Infrastructure

*(Note: All live Step 2 execution results stand at **NOT VERIFIED** during Step 1 read-only audit; below is the verified inventory of test files and runners.)*

| Suite / Runner | Location | Coverage Scope | Current Step 1 Status |
|---|---|---|---|
| **Backend Integration & Unit Tests** | `backend/src/test/java/**` (`32` Java test/support files -> `30` JUnit test classes) via `scripts/qa/run_stage2_backend_tests.ps1` | Flyway V1–V6 schema/constraints, auth/CSRF/RBAC, user/patient/device/assignment/session management, concurrent ingestion/fencing, durable retries, `SlidingWindowScheduler`, `SimulationController`, `DashboardService` query budget & aggregation | **NOT VERIFIED** (Step 2 pending) |
| **Python AI Sidecar Tests** | `ai-service/tests/{test_artifact_and_parity.py,test_fastapi_sidecar.py}` | Model C hash verification, 16-feature parity, 1 Hz bucketing, auth, `VALID`/`DEGRADED`/`REJECTED`/400 validation | **NOT VERIFIED** (Step 2 pending) |
| **Python Simulator Worker Tests** | `simulator-worker/tests/{test_engine_s1_s3.py,test_worker_lifecycle_and_fencing.py}` | Seeded S1–S3 waveform physics, `fast_forward_before_step` resume, quality presets, `409` fencing stop, retry backoff preserving keys, lease expiration halt | **NOT VERIFIED** (Step 2 pending) |
| **Frontend Vitest + RTL** | `frontend/src/test/{StatusBadge,services,DashboardPage,PatientDetailsPage}.test.jsx` via `npm test` | UI badges, `LIVE` dashboard/patient services, `404` simulation handling, waiting/error/degraded/apnea states, `10s` polling, cancel confirmation | **NOT VERIFIED** (Step 2 pending) |
| **Frontend ESLint & Builds** | `npm run lint` / `npx eslint ...` + `npm run build` (`MOCK` & `LIVE`) | Static lint checks + JS bundle verification (zero `:8090`/`:8095`/internal keys in `dist/`) | **WARNING** (`button.jsx:56` pre-existing lint error documented; builds/lint **NOT VERIFIED** in Step 2 yet) |
| **Full-Stack E2E (Playwright)** | `scripts/qa/run_stage4d_e2e.ps1` + `scripts/qa/stage4d_full_stack_e2e.py` | End-to-end PostgreSQL -> Spring Boot -> `ai-service` + `simulator-worker` -> React UI with screenshots | **NOT VERIFIED** (Step 2 pending; note **gap:** extend E2E validation in Step 2 to cover `OPERATOR` login RBAC vs `ADMIN`-only routes and `ai-service` outage -> retry recovery) |

---

## 9. Missing Dependencies or Identified Problems

1. **`WARNING` — Port `8080` Conflict (`httpd.exe`, `PID 7224`):** Spring Boot defaults to `8080`, so starting it cleanly requires `SERVER_PORT=8081` (`SIM_INGESTION_BASE_URL=http://127.0.0.1:8081`, `BACKEND_BASE_URL=http://127.0.0.1:8081`, `VITE_API_BASE_URL=http://127.0.0.1:8081/api/v1`).
2. **`WARNING` — No `.env` Credentials on Disk (`5432` Protected):** Host `somnisense_db` and `somnisense_test_db` require interactive credentials and must remain untouched. All DB-backed tests and E2E runs must spin up ephemeral isolated `%TEMP%` PostgreSQL 19 clusters with SCRAM-SHA-256 random passwords.
3. **`WARNING` — Python Interpreter Selection:** Default PATH Pythons lack FastAPI/pytest/Playwright; Step 2 must invoke `C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe`.
4. **`WARNING` — Pre-Existing Untouched ESLint Error:** `frontend/src/components/ui/button.jsx:56` (`react-refresh/only-export-components`) fails repo-wide `npm run lint`; targeted ESLint over all application/test files outside shadcn `ui/button.jsx` must remain 0 errors/warnings.
5. **`WARNING` — E2E Coverage Gaps for Step 2:** Existing `stage4d_full_stack_e2e.py` exercises `ADMIN` flows and transient dashboard network errors, but does not yet verify live `OPERATOR` role restrictions (`403` on `/api/v1/users`) or end-to-end `ai-service` transient outage (`503` -> `RETRY_WAIT` -> automatic recovery after AI restart). Both should be validated in Step 2 using ephemeral scripts or targeted verification.

---

## 10. Proposed Complete Step 2 Test Campaign Sequence

### Component Validation Matrix

| Component | What Needs to Be Tested | Existing Coverage | Additional Verification for Step 2 | Required Dependencies & Env | Expected Results | Evidence to Collect |
|---|---|---|---|---|---|---|
| **1. Python AI Sidecar** | Model C hash lock, 16-feature parity, `VALID`-only gating, auth & error codes | `ai-service/tests` (2 files, 7 cases) | Live startup `/health`, `/ready`, `X-Internal-AI-Key` rejection under `uvicorn` | `.venv` Python (`3.14.10`), frozen `model_c` artifacts | `7/7` pytest PASS; `/ready` 200 | Pytest log + Model C SHA-256 output |
| **2. Python Simulator Worker** | Determinism, S1–S3 physiology, `fast_forward` resume, `409` fencing, lease expiry, retry backoff | `simulator-worker/tests` (2 files, 10 cases) | Sustained multi-patient cadence under live backend load | `.venv` Python (`3.14.10`) | `10/10` pytest PASS; `databaseAccess: false` | Pytest log |
| **3. Backend + Flyway DB** | Flyway `V1`–`V6` migration/validation, all 30 integration/unit test classes, RBAC, CSRF, ingestion fencing, retry engine, `DashboardService` `<= 10` query budget | `backend/src/test/java` (`30` Surefire XML suites) via `run_stage2_backend_tests.ps1` | Reconcile all 30 XML files vs Maven stdout; assert SQL count (`9`) | Isolated `%TEMP%` PostgreSQL 19 cluster (`somnisense_test_db`), JDK 21, `mvnw.cmd` | `201/201` PASS, `0` skipped, `BUILD SUCCESS` | Reconciled Surefire XML summary + Maven log |
| **4. Frontend Unit / Static** | `StatusBadge`, `dashboardService`, `patientService`, polling lifecycles, waiting/`DEGRADED`/`ERROR` UI states, ESLint, `MOCK` & `LIVE` Vite builds, zero internal URL/key leakage | `frontend/src/test/*` (4 Vitest suites), `eslint`, `vite build` | Verify `button.jsx:56` remains the sole repo lint error and modified files report `0` errors | Node `26.13.1`, npm `11.20.0`, `frontend/node_modules` | Vitest `10/10` PASS; targeted ESLint `0` errors; `MOCK`/`LIVE` build `0`; bundle grep clean | Vitest log, ESLint log, bundle grep output |
| **5. Full-Stack Live E2E** | Auth/CSRF/RBAC (`ADMIN` & `OPERATOR`), empty DB dashboard, 3+ simulated patients (`normal_sleep`, `severe_osa`, `moderate_hypopnea`), real `60s` Model C windows, simulator `start`/`pause`/`resume`/`stop`, `10s` polling, stale-data recovery, `ai-service` outage -> retry recovery, desktop + mobile responsive UI | `run_stage4d_e2e.ps1` + `stage4d_full_stack_e2e.py` | Ephemeral Playwright checks for `OPERATOR` RBAC (`200` dashboard, `403` admin users) and live AI sidecar outage -> retry recovery + zero leftover temp clusters | Isolated `%TEMP%` PostgreSQL 19 (`somnisense_e2e_db`), `ai-service:8090`, `simulator-worker:8095`, Spring Boot `:8081`, Vite `:5173`, Chromium Playwright | Zero `pageerror`, zero unexpected HTTP `>=400`, clean UI recovery, desktop + mobile screenshots clean | Fullstack stdout, Playwright screenshots, teardown `Get-NetTCPConnection` audit |

### Recommended Execution Order for Step 2
1. **Model C SHA-256 & Python Offline Suites:** `ai-service/tests` -> `simulator-worker/tests` (fast, zero DB required).
2. **Backend Database Suite (`somnisense_test_db`):** Spin up isolated `%TEMP%` PostgreSQL 19 cluster -> run `run_stage2_backend_tests.ps1` -> reconcile all 30 Surefire XML files -> tear down test cluster cleanly.
3. **Frontend Static, Unit & Bundle Verification:** `npm test` (Vitest) -> targeted `eslint` + `npm run lint` -> `MOCK` & `LIVE` `vite build` -> bundle secret/port scan.
4. **Full-Stack Live Chromium Playwright Campaign (`somnisense_e2e_db`):** Spin up isolated `%TEMP%` PostgreSQL 19 cluster -> launch `ai-service:8090`, `simulator-worker:8095`, Spring Boot `:8081`, Vite `:5173` -> run standard `stage4d_full_stack_e2e.py` + additional `OPERATOR` RBAC & transient `ai-service` retry-recovery live scenario -> tear down all services & `%TEMP%` cluster.
5. **Cleanup & Final Validation Report:** Verify zero leftover processes/temp files, untouched protected files/Model C hashes, and publish final Step 2 validation report.

---

## 11. Risks and Precautions

- **Windows Handle Inheritance on `pg_ctl`:** Starting `pg_ctl -w start` directly under piped PowerShell shells hangs parent stdout pipes; always launch `postgres.exe` with `-RedirectStandardOutput`/`-RedirectStandardError` and poll readiness via TCP/`psql.exe` before tearing down cleanly with `pg_ctl -m fast stop`.
- **CSRF Test-Context Safety:** Existing `MockMvc` context relies on singleton `CookieCsrfTokenRepository`; never introduce `SecurityMockMvcRequestPostProcessors.csrf()` if any new backend test is added later.
- **Credential & DB Protection:** Never touch port `5432` (`somnisense_db` or host `somnisense_test_db`), never write `.env` files with credentials inside the workspace, and always delete temporary password files in `finally`.
- **Stage 5 Precondition Note:** Stage 4 simulation is ready as a software baseline; physical pulse-oximeter hardware/gateway integration and clinical validation belong strictly to Stage 5 and are not simulated hardware truth.

---

## 12. Readiness Verdict

- **Overall Pre-Test System Readiness:** **PASS** (with 4 documented operational `WARNING`s mitigated by isolated `%TEMP%` PostgreSQL clusters, Spring Boot port `8081`, `.venv` Python targeting, and ignoring pre-existing untouched `button.jsx:56`).
- **Authorized Scope Check:** Zero code edits, zero package installs, zero server starts/stops, zero DB migrations, and zero Git writes performed in Step 1. Ready to start Step 2 upon user confirmation.
