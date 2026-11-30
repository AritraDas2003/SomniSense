# SOMNISENSE Complete System Validation Campaign — Step 2B: Spring Boot Backend and PostgreSQL Validation

- **Campaign Step:** Step 2B (Backend & PostgreSQL Validation Only)
- **Execution Date:** 2026-11-27
- **Repository:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`
- **Branch:** `stage4/continuous-monitoring-simulator`
- **Baseline Commit (`HEAD`):** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Verdict:** **STEP 2B PASS WITH WARNINGS**

> **Verdict Rationale:** All functional, database migration, concurrency, RBAC/security, ingestion, AI-scheduler/evaluation, simulation fencing, and dashboard SQL-budget checks **passed (201/201 tests, 0 failures, 0 errors, 0 skipped)** against an isolated PostgreSQL 19.0 instance, with zero host database impact and clean post-test teardown. The verdict carries non-blocking **warnings** solely due to third-party tooling/runtime notices observed in the logs (Flyway advisory that PostgreSQL 19.0 is newer than Flyway's verified v18 baseline, JDK 21 dynamic Mockito agent self-attachment warning, and HTTP 401 Maven metadata lookups on optional external Redgate/Flyway feeds).

---

## 1. Pre-Execution Readiness & Git Baseline

| Check | Observed Result |
|---|---|
| Git branch (`git rev-parse --abbrev-ref HEAD`) | `stage4/continuous-monitoring-simulator` |
| Git `HEAD` (`git rev-parse HEAD`) | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| Untracked files before Step 2B (`git status --short --untracked-files=all`) | Only prior campaign reports: `docs/qa/SOMNISENSE_SYSTEM_PRETEST_AUDIT.md`, `docs/qa/SOMNISENSE_STEP_2A_PYTHON_VALIDATION_REPORT.md` |
| Tracked working-tree modifications | None |
| PostgreSQL toolchain on `PATH` | `initdb.exe`, `postgres.exe`, `pg_ctl.exe`, `psql.exe` (`PostgreSQL 19.0`) |
| Host PostgreSQL service before run | `postgresql-x64-19` (`Status: Running`), listening on `0.0.0.0:5432` and `::5432` (`PID 13740`) |
| Port `8081` availability before run | Free (`0` listeners) |

---

## 2. Isolated Temporary PostgreSQL 19.0 Setup & Lifecycle

To avoid interfering with the host PostgreSQL service (`PID 13740` on port `5432`) and without requiring host database credentials, an ephemeral PostgreSQL 19.0 cluster was created in Windows `%TEMP%` for Step 2B and torn down in a guaranteed `try/finally` block.

| Parameter / Step | Observed Value |
|---|---|
| Cluster root directory | `C:\Users\LORD\AppData\Local\Temp\somnisense_step2b_0c109f6c98` (deleted in cleanup) |
| Loopback address & dynamically allocated port | `127.0.0.1:64807` |
| Authentication & credentials | `scram-sha-256`, ephemeral 28-character password stored in temporary `--pwfile`, user `somnisense_qa` |
| `initdb.exe` execution | Exit `0` (`8.08 s`, `UTF8`, `--no-locale`) |
| `postgres.exe` startup (`PID 25632`) | Ready in `0.58 s` |
| Verified identity query (`psql.exe`) | `127.0.0.1`, port `64807`, database `postgres`, user `somnisense_qa`, `PostgreSQL 19.0 on x86_64-windows, compiled by msvc-19.44.35230, 64-bit` |
| Graceful shutdown (`pg_ctl -m fast stop`) | Exit `0`, `proc_exited=True` (`4.07 s`) |
| Post-teardown cluster directory removed | `True` (`0` remaining `somnisense_step2b*` directories in `%TEMP%`) |
| Post-teardown port `64807` free | `True` |
| Host PostgreSQL `postgresql-x64-19` (`5432`) after run | `Running`, `PID 13740` unchanged (`unchanged=True`) |

---

## 3. Official Backend QA Runner Execution

Executed `scripts/qa/run_stage2_backend_tests.ps1` with temporary environment overrides (`SOMNISENSE_QA_DB_HOST=127.0.0.1`, `SOMNISENSE_QA_DB_PORT=64807`, `SOMNISENSE_QA_DB_USER=somnisense_qa`, `SOMNISENSE_QA_DB_NAME=somnisense_test_db`, `SOMNISENSE_QA_DB_PASSWORD_FILE`).

- **Database safety guard:** `run_stage2_backend_tests.ps1` verified `$TestDbName -eq 'somnisense_test_db'`, confirmed `psql` connectivity to `postgres`, auto-created `somnisense_test_db` owned by `somnisense_qa`, verified `SELECT current_database()` returned `somnisense_test_db`, and cleared `SOMNISENSE_QA_DB_*` variables immediately after execution.
- **Hibernate & Flyway test configuration (`backend/src/test/resources/application-test.properties` & `backend/src/main/resources/application.properties`):** `TEST_DB_URL` pointed directly at `jdbc:postgresql://127.0.0.1:64807/somnisense_test_db`, with `spring.jpa.hibernate.ddl-auto=validate`, `spring.flyway.locations=classpath:db/migration`, `spring.flyway.clean-disabled=true`, and `somnisense.ai.scheduler.enabled=false`.
- **Execution timing & exit status:**
  - Wrapper (`run_stage2_backend_tests.ps1`) total elapsed time: `57.59 s`
  - Maven reported total time: `53.627 s`
  - Maven exit code: `0` (`BUILD SUCCESS`)
  - Runner reconciled output: `Surefire summary: Total=201, Passed=201, Failures=0, Errors=0, Skipped=0`

> **Operational Observation on PowerShell `2>&1` Capture:** During an initial harness wrapper attempt using `powershell.exe ... 2>&1` under `$ErrorActionPreference = 'Stop'`, the JVM's stderr warning for Mockito self-attachment triggered a PowerShell `NativeCommandError` before completion. Running `run_stage2_backend_tests.ps1` via `Start-Process` with separated stdout/stderr redirection resolved this wrapper behavior without modifying any repository files.

---

## 4. Reconciled Surefire XML & Test Suite Breakdown

Reconciliation across all `30` generated `backend/target/surefire-reports/TEST-*.xml` files exactly matches the Maven console total (`201` run, `0` failures, `0` errors, `0` skipped; summed suite time `49.208 s`):

| Test Suite | Tests | Failures | Errors | Skipped | Time (s) |
|---|---:|---:|---:|---:|---:|
| `com.somnisense.backend.ai.AiSidecarClientRetryTest` | 2 | 0 | 0 | 0 | 1.304 |
| `com.somnisense.backend.ai.SlidingWindowSchedulerIntegrationTest` | 6 | 0 | 0 | 0 | 9.773 |
| `com.somnisense.backend.ai.WindowEvaluationServiceTest` | 5 | 0 | 0 | 0 | 1.371 |
| `com.somnisense.backend.assignment.AssignmentTest` | 13 | 0 | 0 | 0 | 6.374 |
| `com.somnisense.backend.assignment.ConcurrentAssignmentTest` | 10 | 0 | 0 | 0 | 0.631 |
| `com.somnisense.backend.auth.AuthFlowTest` | 18 | 0 | 0 | 0 | 4.306 |
| `com.somnisense.backend.BackendApplicationTests` | 3 | 0 | 0 | 0 | 0.024 |
| `com.somnisense.backend.common.exception.GlobalExceptionHandlerTest` | 14 | 0 | 0 | 0 | 1.190 |
| `com.somnisense.backend.common.web.CorrelationIdFilterTest` | 4 | 0 | 0 | 0 | 0.028 |
| `com.somnisense.backend.dashboard.DashboardSummaryIntegrationTest` | 3 | 0 | 0 | 0 | 1.006 |
| `com.somnisense.backend.device.DeviceManagementTest` | 11 | 0 | 0 | 0 | 2.989 |
| `com.somnisense.backend.device.service.DeviceUnitTest` | 3 | 0 | 0 | 0 | 0.366 |
| `com.somnisense.backend.ingestion.ConcurrentIngestionTest` | 5 | 0 | 0 | 0 | 0.848 |
| `com.somnisense.backend.ingestion.IngestionTest` | 13 | 0 | 0 | 0 | 2.286 |
| `com.somnisense.backend.ingestion.ReadingQueryTest` | 5 | 0 | 0 | 0 | 1.180 |
| `com.somnisense.backend.patient.PatientManagementTest` | 11 | 0 | 0 | 0 | 2.952 |
| `com.somnisense.backend.patient.service.PatientCodeTest` | 3 | 0 | 0 | 0 | 0.366 |
| `com.somnisense.backend.prediction.InferenceJobServiceTest` | 3 | 0 | 0 | 0 | 0.368 |
| `com.somnisense.backend.prediction.PredictionApiTest` | 3 | 0 | 0 | 0 | 0.838 |
| `com.somnisense.backend.prediction.PredictionMigrationAndConstraintsTest` | 3 | 0 | 0 | 0 | 0.316 |
| `com.somnisense.backend.prediction.PredictionServiceTest` | 5 | 0 | 0 | 0 | 0.568 |
| `com.somnisense.backend.security.AdminBootstrapIntegrationTest` | 2 | 0 | 0 | 0 | 1.071 |
| `com.somnisense.backend.security.AdminBootstrapTest` | 6 | 0 | 0 | 0 | 0.119 |
| `com.somnisense.backend.security.RestAccessDeniedHandlerTest` | 1 | 0 | 0 | 0 | 0.008 |
| `com.somnisense.backend.session.ConcurrentSessionTest` | 10 | 0 | 0 | 0 | 0.629 |
| `com.somnisense.backend.session.SessionTest` | 9 | 0 | 0 | 0 | 2.444 |
| `com.somnisense.backend.simulation.SimulationControllerIntegrationTest` | 1 | 0 | 0 | 0 | 0.326 |
| `com.somnisense.backend.simulation.SimulationMigrationV6AndFencingTest` | 5 | 0 | 0 | 0 | 0.611 |
| `com.somnisense.backend.user.LastAdminProtectionTest` | 6 | 0 | 0 | 0 | 0.307 |
| `com.somnisense.backend.user.UserManagementTest` | 18 | 0 | 0 | 0 | 4.609 |
| **Total (`30` Surefire XML files)** | **201** | **0** | **0** | **0** | **49.208** |

---

## 5. Dashboard SQL Query Budget Check

Observed in `DashboardSummaryIntegrationTest` log output:

```text
Measured DashboardService SQL prepared statements (55 active sessions): 9
```

The `DashboardService` query count remained bounded at `9` prepared SQL statements across 55 active sessions.

---

## 6. Live PostgreSQL Schema, Flyway History & Index Inspection (Pre-Teardown)

Before shutting down the temporary cluster, `psql.exe` inspected `somnisense_test_db` on `127.0.0.1:64807`:

### 6.1 Databases Created on Ephemeral Cluster
- `postgres`
- `somnisense_test_db`

### 6.2 `flyway_schema_history`
All `6` migrations validated and applied cleanly (`success = t`):

| Rank | Version | Description | Script | Time (ms) | Success |
|---:|---|---|---|---:|:---:|
| 1 | `1` | `baseline` | `V1__baseline.sql` | 86 | `t` |
| 2 | `2` | `device assignment active uniqueness` | `V2__device_assignment_active_uniqueness.sql` | 6 | `t` |
| 3 | `3` | `monitoring session active uniqueness` | `V3__monitoring_session_active_uniqueness.sql` | 5 | `t` |
| 4 | `4` | `sensor reading indexes` | `V4__sensor_reading_indexes.sql` | 7 | `t` |
| 5 | `5` | `predictions indexes and simulator runs` | `V5__predictions_indexes_and_simulator_runs.sql` | 18 | `t` |
| 6 | `6` | `inference jobs and simulation leases` | `V6__inference_jobs_and_simulation_leases.sql` | 13 | `t` |

### 6.3 Tables, Constraints & Indexes Verified in `public`
- **Tables (`13` total = `12` application tables + `flyway_schema_history`):** `audit_logs`, `device_assignments`, `devices`, `flyway_schema_history`, `inference_window_jobs`, `monitoring_sessions`, `patient_contacts`, `patient_medical_details`, `patients`, `predictions`, `sensor_readings`, `simulation_runs`, `users`.
- **Hibernate schema validation:** `spring.jpa.hibernate.ddl-auto=validate` succeeded with zero schema-validation errors.
- **Constraints (`44` constraint summary groups across `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, and `CHECK` constraints):** verified present across all 13 tables.
- **Indexes (`34` indexes in `public`):** including all key partial/unique/query indexes:
  - `ux_device_assignments_active_device` (`WHERE released_at IS NULL`)
  - `ux_device_assignments_active_patient` (`WHERE released_at IS NULL`)
  - `ux_monitoring_sessions_active_assignment` (`WHERE (status)::text = 'ACTIVE'::text`)
  - `ux_monitoring_sessions_active_patient` (`WHERE (status)::text = 'ACTIVE'::text`)
  - `ux_sensor_readings_device_reading_key` (`WHERE reading_key IS NOT NULL`)
  - `ix_sensor_readings_session_measured` (`(session_id, measured_at)`)
  - `ux_predictions_session_model_window` (`(session_id, model_version, window_start, window_end)`)
  - `ix_predictions_session_window_end` (`(session_id, window_end DESC)`)
  - `ux_inference_jobs_session_model_window` (`(session_id, model_version, window_start, window_end)`)
  - `ix_inference_jobs_retry_due` (`WHERE (status)::text = 'RETRY_WAIT'::text`)
  - `ix_simulation_runs_active_lease` (`WHERE (status)::text = 'RUNNING'::text`)
  - `ix_simulation_runs_status` (`(status)`)

### 6.4 Post-Test Row Counts in `somnisense_test_db` (Prior to Cluster Deletion)
- `flyway_schema_history`: `6`
- `users`: `2`
- `audit_logs`: `2`
- `device_assignments`, `devices`, `inference_window_jobs`, `monitoring_sessions`, `patient_contacts`, `patient_medical_details`, `patients`, `predictions`, `sensor_readings`, `simulation_runs`: `0` each.

---

## 7. Non-Blocking Warnings & Observations

All functional assertions passed (`201/201`); the following non-blocking warnings were logged by runtime dependencies during the test run:

1. **Flyway PostgreSQL 19.0 advisory:**
   `WARN ... o.f.c.internal.database.base.Database : Using PostgreSQL 19.0 which is newer than the version Flyway has been verified with. The latest verified version of PostgreSQL is 18.` (All V1–V6 migrations applied and validated without error.)
2. **JDK 21 / Mockito dynamic agent self-attachment (`stderr`):**
   `Mockito is currently self-attaching to enable the inline-mock-maker. This will no longer work in future releases of the JDK...` and `WARNING: Dynamic loading of agents will be disallowed by default in a future release`.
3. **Maven optional repository metadata lookup warnings:**
   `[WARNING] Could not transfer metadata /.meta/prefixes.txt from/to flyway-community-db-support ... HTTP Status: 401` and `... from/to MavenFeed ... HTTP Status: 401`.
4. **Expected test-induced WARN/ERROR log lines:**
   Simulated HTTP 4xx/5xx/timeout/crash/invalid-key/startup-recovery log entries emitted deliberately inside negative/fault-injection test suites (`AiSidecarClientRetryTest`, `SlidingWindowSchedulerIntegrationTest`, `WindowEvaluationServiceTest`, `GlobalExceptionHandlerTest`, `IngestionTest`, `AdminBootstrapTest`, `SimulationMigrationV6AndFencingTest`), all of which passed.

---

## 8. Post-Execution Protection & Cleanliness Verification

| Invariant | Verified Result |
|---|---|
| `git status --short --untracked-files=all` | Only QA markdown reports (`SOMNISENSE_SYSTEM_PRETEST_AUDIT.md`, `SOMNISENSE_STEP_2A_PYTHON_VALIDATION_REPORT.md`, plus this report) |
| Tracked source, Flyway migrations (`V1`–`V6`), QA scripts | Zero modifications |
| Frozen Model C artifacts (`ai-service/artifacts/model_c/*`) SHA-256 | All 5 files unchanged:<br>- `feature_schema.json`: `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`<br>- `inference.py`: `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`<br>- `model_c_pipeline.joblib`: `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`<br>- `model_manifest.json`: `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`<br>- `model_metadata.json`: `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714` |
| Read-only prototype `C:\Users\LORD\Downloads\Minor_Project\SomniSense` | Untouched during Step 2B (latest app test file mtime remains `2026-11-24 19:49:26`) |
| Residual `%TEMP%\somnisense_step2b*` directories | `0` |
| Residual temporary PostgreSQL / test JVM processes | `0` (only pre-existing VS Code IDE language-server Java PIDs `26996` and `29464` and host `postgresql-x64-19` `PID 13740` running on `5432`) |
