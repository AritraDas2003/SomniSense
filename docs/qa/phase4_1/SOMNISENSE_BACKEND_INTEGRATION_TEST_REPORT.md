# SOMNISENSE — Phase 4.1 Complete Backend Integration Test Report

| Field | Verified Value |
|---|---|
| **Execution Script** | [scripts/qa/phase4_1/run_phase4_1_backend_tests.ps1](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase4_1/run_phase4_1_backend_tests.ps1) |
| **Evidence Artifact** | [docs/qa/evidence/phase4_1/backend_surefire_summary.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase4_1/backend_surefire_summary.json) |
| **Database Infrastructure** | Ephemeral `%TEMP%` PostgreSQL 19 cluster on isolated loopback `127.0.0.1:49934` (`somnisense_test_db`) |
| **Host Services Protection** | `postgresql-x64-19` & `PEMHTTPD-x64` (`8080`) untouched |
| **Result** | **`222 / 222` PASSED (`0` failed, `0` errors, `0` skipped) in `68.16 s`** |

---

## 1. Execution & Isolation Details

- **Command:** `powershell -ExecutionPolicy Bypass -File scripts\qa\phase4_1\run_phase4_1_backend_tests.ps1` (invoking `.\mvnw.cmd test -B` in `backend/`)
- **Runtime:** Java `21.0.13`, Spring Boot `4.2.0`, Flyway `V1`–`V8` applied freshly onto ephemeral `somnisense_test_db`.
- **Safety Invariants:** Credentials randomized per run and deleted in `finally`; temp DB process terminated and `%TEMP%\somni_pg_phase41_be_*` removed cleanly after Surefire completion.

---

## 2. Suite-by-Suite Surefire Breakdown (`37` Test Suites = `222` Tests)

| Test Suite Class | Tests | Passed | Failed | Skipped | Time (`s`) |
|---|---:|---:|---:|---:|---:|
| `AiSidecarClientRetryTest` | 2 | 2 | 0 | 0 | 1.310 |
| `Phase3a1ClosureAuditIntegrationTest` | 3 | 3 | 0 | 0 | 8.315 |
| `Phase3a2FragmentedDeliveryIntegrationTest` | 6 | 6 | 0 | 0 | 2.124 |
| `Phase3aLateDataBackfillIntegrationTest` | 3 | 3 | 0 | 0 | 0.619 |
| `Phase41RollingBaselineBackfillAuditTest` *(New Phase 4.1)* | 1 | 1 | 0 | 0 | 0.710 |
| `SlidingWindowSchedulerIntegrationTest` | 6 | 6 | 0 | 0 | 3.322 |
| `WindowEvaluationServiceTest` | 5 | 5 | 0 | 0 | 1.466 |
| `AssignmentTest` | 13 | 13 | 0 | 0 | 6.932 |
| `ConcurrentAssignmentTest` | 10 | 10 | 0 | 0 | 0.734 |
| `AuthFlowTest` | 18 | 18 | 0 | 0 | 4.524 |
| `BackendApplicationTests` | 3 | 3 | 0 | 0 | 0.033 |
| `GlobalExceptionHandlerTest` | 14 | 14 | 0 | 0 | 1.268 |
| `CorrelationIdFilterTest` | 4 | 4 | 0 | 0 | 0.036 |
| `DashboardSummaryIntegrationTest` | 3 | 3 | 0 | 0 | 1.089 |
| `DeviceManagementTest` | 11 | 11 | 0 | 0 | 3.167 |
| `DeviceUnitTest` | 3 | 3 | 0 | 0 | 0.390 |
| `ConcurrentIngestionTest` | 5 | 5 | 0 | 0 | 0.891 |
| `IngestionTest` | 13 | 13 | 0 | 0 | 2.411 |
| `ReadingQueryTest` | 5 | 5 | 0 | 0 | 1.421 |
| `SensorDataContractAndIngestionTest` | 3 | 3 | 0 | 0 | 0.706 |
| `PatientManagementTest` | 11 | 11 | 0 | 0 | 3.475 |
| `PatientCodeTest` | 3 | 3 | 0 | 0 | 0.543 |
| `BackfillCoverageReadinessAndPolicyTest` | 3 | 3 | 0 | 0 | 0.004 |
| `InferenceJobServiceTest` | 3 | 3 | 0 | 0 | 0.414 |
| `Phase3cScoreAndQualityPropagationTest` | 2 | 2 | 0 | 0 | 0.511 |
| `PredictionApiTest` | 3 | 3 | 0 | 0 | 0.944 |
| `PredictionMigrationAndConstraintsTest` | 3 | 3 | 0 | 0 | 0.381 |
| `PredictionServiceTest` | 5 | 5 | 0 | 0 | 0.602 |
| `AdminBootstrapIntegrationTest` | 2 | 2 | 0 | 0 | 1.066 |
| `AdminBootstrapTest` | 6 | 6 | 0 | 0 | 0.146 |
| `RestAccessDeniedHandlerTest` | 1 | 1 | 0 | 0 | 0.010 |
| `ConcurrentSessionTest` | 10 | 10 | 0 | 0 | 0.740 |
| `SessionTest` | 9 | 9 | 0 | 0 | 2.674 |
| `SimulationControllerIntegrationTest` | 1 | 1 | 0 | 0 | 0.362 |
| `SimulationMigrationV6AndFencingTest` | 5 | 5 | 0 | 0 | 0.693 |
| `LastAdminProtectionTest` | 6 | 6 | 0 | 0 | 0.344 |
| `UserManagementTest` | 18 | 18 | 0 | 0 | 4.907 |
| **Total (`37` Suites)** | **222** | **222** | **0** | **0** | **68.16 s** |

*(Closed historical `AUD-013` backend DB re-execution gap cleanly.)*
