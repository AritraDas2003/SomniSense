# SOMNISENSE — Phase 3A Regression Test Report

**Execution Date:** 2026-11-27  
**Environment:** Windows 11, Java 21 (`.\mvnw.cmd test`), Python 3.14.10 (`SomniSense\.venv\Scripts\python.exe -m pytest`), Isolated `%TEMP%` PostgreSQL 19.0 (`127.0.0.1` ephemeral port), Node.js/Vitest `5.1.2`

---

## 1. Summary Table Across All Suites

| Suite | Scope | Executed | Passed | Failed | Skipped | Duration | Result |
|---|---|---:|---:|---:|---:|---:|---|
| Python `ai-service/tests` | Model C hashes/parity, channel-wise aggregation (`C1`/`C2`), domain contract & `B9` sidecar gating | 11 | 11 | 0 | 0 | 1.85 s | PASS |
| Python `simulator-worker/tests` | S1–S3 engine determinism, fencing, lease backoff & lifecycle regressions | 10 | 10 | 0 | 0 | 4.72 s | PASS |
| Spring Boot Backend (`backend\mvnw.cmd test`) | Full Flyway `V1`–`V7`, security, ingestion, contract boundaries, `B9`, late-data backfill & Stage 1–4 suites against isolated PostgreSQL 19 | 207 | 207 | 0 | 0 | 58.62 s | PASS |
| React Frontend (`npm test -- --run`) | Dashboard, Patient Details, Badges & Service contract suites | 10 | 10 | 0 | 0 | 4.02 s | PASS |
| **Total Automated Checks** | **Full cross-stack regression + Phase 3A suite** | **238** | **238** | **0** | **0** | **—** | **PASS** |

---

## 2. Phase 3A Specific Test Coverage Matrix

### A. Python `ai-service` (`pytest ai-service/tests -v`)
- `test_frozen_artifact_hashes_and_zero_fitting`: Verifies SHA-256 digests and unfitted pipeline integrity.
- `test_16_feature_schema_ordering_and_probability_parity`: Verifies exact 16-feature vector ordering and probability parity.
- `test_1hz_timestamp_bucketing_duplicates_subsecond_and_sanitization`: Preserves existing deterministic same-bucket tie-breaking and sub-second mapping.
- `test_channel_wise_partial_null_aggregation_c1_and_c2` (**New**):
  - **C1**: `(SpO2=95.0, None)` followed by `(None, HR=72.0)` in same 1s bucket preserves both channels.
  - **C2**: `(None, HR=68.0)` followed by `(SpO2=96.0, None)` in same 1s bucket preserves both channels.
  - Trailing `(None, None)` leaves prior values untouched; unobserved buckets remain `NaN`/`MISSING` (zero forward-fill across seconds); sibling invalid (`240.0` HR) leaves `SpO2=97.0` intact; same-bucket `45.0 -> 93.0` recovers `VALID_MODEL_INPUT`, while `93.0 -> 45.0` becomes `OUT_OF_MODEL_RANGE`.
- `test_canonical_classification_bounds_and_invalid_vs_empty` (**New**): Verifies every SpO2 (`39.9`, `40.0`, `49.99`, `50.0`, `100.0`, `100.1`) and HR (`19.9`, `20.0`, `29.99`, `30.0`, `220.0`, `220.01`, `250.0`, `250.1`) boundary, `bool`/`NaN`/`Inf`/string classification as `MALFORMED`, and `REJECT_INVALID_VALUES` vs `REJECT_EMPTY`.
- `test_partial_null_interleaved_stream_evaluates_valid_c1_c2` (**New**): Full 360s interleaved partial-null HTTP sidecar request evaluates to `COMPLETED` / `NORMAL` / `VALID`.
- `test_out_of_model_range_b9_blocks_inference_and_emits_explicit_reason` (**New**): Full-window `SpO2=45.0`, single-sample `SpO2=45.0`, dual-channel `SpO2=45.0` + `HR=240.0` all return `REJECTED` with `SPO2:OUT_OF_MODEL_RANGE` / `HR:OUT_OF_MODEL_RANGE` while `predict_observation` call count remains `0`; boolean reading payload rejected with HTTP `400`.

### B. Spring Boot Backend (`backend\mvnw.cmd test` on PostgreSQL 19.0)
- `SensorDataContractAndIngestionTest` (**New**, 3 integration tests):
  - Boundary classification across `SensorDataContract.classifySpo2` and `classifyHeartRate`.
  - `IngestionService` HTTP ingestion tracking `accepted`, `outOfModelRange`, partial-null tolerance (`(95, null)` + `(null, 71)`), and out-of-physical-range rejections (`39.99`, `250.01`).
  - **B9** end-to-end: `SpO2=45.0` persisted through ingestion and passed cleanly through `WindowEvaluationService` into a `Prediction` with `REJECTED` + `SPO2:OUT_OF_MODEL_RANGE`.
- `Phase3aLateDataBackfillIntegrationTest` (**New**, 3 integration tests):
  - **Source-aware grace lag**: `SIMULATED` window evaluates at `+63s` (`3s` lag) while `PHYSICAL` waits until `+70s` (`10s` lag).
  - **15-second delayed physical batch & zero duplicates**: Partial `[0..20s)` triggers `REJECTED` (`revision=1`, `backfillCount=0`) at `+70s`; delayed `[20..60s)` arrives afterward, schedules `InferenceJobKind.BACKFILL`, updates the single `Prediction` row UUID atomically to `COMPLETED` (`revision=2`, `backfillCount=1`, `initialInputQualityStatus=REJECTED`, `initialErrorMessage` preserved, `lastBackfilledAt` populated), and refuses any mutation when extra late data arrives inside that `COMPLETED` window.
  - **Bounded cap, source isolation & exhaustion safety**: Confirms Flyway `V7` DB constraints (`chk_inference_window_jobs_kind`, `chk_predictions_revision_positive`, `chk_predictions_backfill_count_non_negative`, `chk_predictions_initial_quality_status`), enforces max `1` backfill per window, proves `SIMULATED` sessions never enqueue backfill jobs, and verifies `BACKFILL` failure (`FAILED_EXHAUSTED`) never overwrites a `REJECTED` prediction with `PredictionStatus.ERROR`.
- `SimulationMigrationV6AndFencingTest`: Updated migration version assertion to verify clean Flyway sequence `"1"` through `"7"`.
