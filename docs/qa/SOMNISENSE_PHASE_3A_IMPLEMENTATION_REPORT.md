# SOMNISENSE — Phase 3A Implementation Report

**Scope:** Phase 3A — Sensor Data Contract, Channel-Wise Aggregation & Late-Data Handling  
**Workspace:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`  
**Branch / Base Commit:** `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`  
**Verdict:** IMPLEMENTED & VERIFIED (All automated regression suites pass; frozen Model C digests unchanged)

---

## 1. Root Causes Resolved

1. **Defect A (Partial-Null Channel Clobbering — Scenarios C1 & C2):**
   - *Root Cause:* `ai-service/app/signal_processing.py::build_1hz_causal_grid` unconditionally overwrote both `spo2_arr[bucket]` and `hr_arr[bucket]` on every sorted reading inside the same 1s bucket. A partial reading `(NULL, HR)` wiped an earlier valid `SpO2`, and `(SpO2, NULL)` wiped an earlier valid `HR`.
   - *Fix:* Implemented `build_1hz_causal_grid_with_metadata(...)` with `_apply_channel_sample(...)`, resolving each channel independently inside every 1s bucket (`MISSING` never clears an existing value or provenance on that channel; non-missing updates only that channel; empty buckets remain `np.nan` with zero cross-bucket forward-fill). Retained `build_1hz_causal_grid(...)` returning `(spo2, hr, timestamps)` cleanly.

2. **Canonical Sensor Data Contract & Out-of-Model Handling (Scenario B9):**
   - *Root Cause:* Backend accepted `SpO2 in [40, 100]` and `HR in [20, 250]`, while Python sanitized out-of-model values (`SpO2=45%`) silently to `NaN` with no distinct classification — causing all-45% windows to misreport `EMPTY`/`REJECT_EMPTY` and risking valid-looking evaluation where non-model data entered.
   - *Fix:* Created shared contract constants/classifiers in `SensorDataContract.java` (`VALID_MODEL_INPUT`, `OUT_OF_MODEL_RANGE`, `OUT_OF_PHYSICAL_STORAGE_RANGE`, `MISSING`) and `signal_processing.py` (`classify_spo2_reading`, `classify_hr_reading`), added `outOfModelRange` count to `IngestionResult`, rejected boolean inputs in Pydantic `ReadingInput`, updated `evaluate_channel_quality` & `evaluate_combined_channel_quality` so any `OUT_OF_MODEL_RANGE` bucket inside the evaluation window explicitly emits `OUT_OF_MODEL_RANGE` (`SPO2:OUT_OF_MODEL_RANGE` / `HR:OUT_OF_MODEL_RANGE`) and blocks Model C inference (`predict_observation` never invoked), and separated all-invalid channels as `REJECT_INVALID_VALUES` vs `REJECT_EMPTY`.

3. **Late-Data & Bounded Backfill Pipeline (15-Second Delayed Hardware Batch):**
   - *Root Cause:* `SlidingWindowScheduler` evaluated windows with a uniform `3s` grace lag without `SourceType` differentiation or a mechanism to re-evaluate a `REJECTED` window when late hardware telemetry arrives.
   - *Fix:*
     - Added strictly additive Flyway migration `V7__phase3a_late_data_and_backfill.sql` (`revision`, `backfill_count`, `initial_input_quality_status`, `initial_error_message`, `last_backfilled_at` on `predictions`; `job_kind` on `inference_window_jobs`), leaving `V1`–`V6` and `ux_predictions_session_model_window` untouched.
     - Differentiated forward grace lag in `SlidingWindowScheduler` via single batch `MonitoringSessionRepository.findSourceTypesBySessionIds(...)` (`3s` for `SIMULATED`, `10s` for `PHYSICAL`).
     - Added bounded `BACKFILL` scheduling in `IngestionService` / `InferenceJobService` (`SourceType.PHYSICAL` only, overlapping `REJECTED` windows within `180s`, max `1` re-evaluation) and atomic native SQL Compare-And-Set updates in `PredictionRepository.applyBoundedBackfillUpdate(...)` (`WHERE id = :predictionId AND prediction_status = 'REJECTED' AND backfill_count < :maxBackfillReevaluations`), keeping `Prediction` `@Immutable` for standard JPA operations while updating the single window record cleanly with full audit provenance.

---

## 2. File Inventory

### Created Files
- `backend/src/main/resources/db/migration/V7__phase3a_late_data_and_backfill.sql`
- `backend/src/main/java/com/somnisense/backend/common/domain/SensorDataContract.java`
- `backend/src/main/java/com/somnisense/backend/prediction/entity/InferenceJobKind.java`
- `backend/src/test/java/com/somnisense/backend/ingestion/SensorDataContractAndIngestionTest.java`
- `backend/src/test/java/com/somnisense/backend/ai/Phase3aLateDataBackfillIntegrationTest.java`

### Modified Files
- `ai-service/app/signal_processing.py`
- `ai-service/app/model_engine.py`
- `ai-service/app/schemas.py`
- `ai-service/tests/test_artifact_and_parity.py`
- `ai-service/tests/test_fastapi_sidecar.py`
- `backend/src/main/resources/application.properties`
- `backend/src/main/java/com/somnisense/backend/ai/config/AiSchedulerProperties.java`
- `backend/src/main/java/com/somnisense/backend/ai/service/SlidingWindowScheduler.java`
- `backend/src/main/java/com/somnisense/backend/ingestion/dto/IngestionResult.java`
- `backend/src/main/java/com/somnisense/backend/ingestion/service/IngestionService.java`
- `backend/src/main/java/com/somnisense/backend/prediction/entity/InferenceWindowJob.java`
- `backend/src/main/java/com/somnisense/backend/prediction/entity/Prediction.java`
- `backend/src/main/java/com/somnisense/backend/prediction/repository/PredictionRepository.java`
- `backend/src/main/java/com/somnisense/backend/prediction/service/InferenceJobService.java`
- `backend/src/main/java/com/somnisense/backend/prediction/service/PredictionService.java`
- `backend/src/main/java/com/somnisense/backend/session/repository/MonitoringSessionRepository.java`
- `backend/src/test/java/com/somnisense/backend/simulation/SimulationMigrationV6AndFencingTest.java`

---

## 3. Model C Artifact Integrity Verification

Verified via PowerShell `Get-FileHash -Algorithm SHA256 ai-service\artifacts\model_c\*`:

| Artifact | Verified SHA-256 Digest | Status |
|---|---|---|
| `feature_schema.json` | `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7` | Unchanged |
| `inference.py` | `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb` | Unchanged |
| `model_c_pipeline.joblib` | `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca` | Unchanged |
| `model_manifest.json` | `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418` | Unchanged |
| `model_metadata.json` | `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714` | Unchanged |

Read-only prototype `C:\Users\LORD\Downloads\Minor_Project\SomniSense` was not modified. Host Windows services remain untouched (`PEMHTTPD-x64 = Running`, `postgresql-x64-19 = Stopped`).
