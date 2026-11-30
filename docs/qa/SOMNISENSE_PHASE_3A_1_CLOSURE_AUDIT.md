# SOMNISENSE — Phase 3A.1 Final Closure Audit

| Field | Value |
|---|---|
| **Document ID** | PHASE-3A-1-CLOSURE-AUDIT |
| **Date** | 2026-11-27 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Read-Only Prototype** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense` (untouched) |
| **Branch / Base HEAD** | `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Phase 3A.1 Verdict** | **`PHASE 3A CLOSED WITH DOCUMENTED LIMITATIONS`** |

---

## 1. Executive Summary

An independent code, schema, concurrency, signal-processing, and test audit was executed across all Phase 3A deliverables. During **Audit B**, a reproducible concurrency race was uncovered in `InferenceJobService.scheduleBackfillIfEligible(...)`: concurrent ingestion requests targeting the same `REJECTED` physical window could race on `ux_inference_jobs_session_model_window`, causing a `DataIntegrityViolationException` that rolled back an otherwise valid `sensor_readings` ingestion transaction. That defect was fixed with an atomic PostgreSQL native `INSERT ... ON CONFLICT DO UPDATE` upsert (`InferenceWindowJobRepository.scheduleBackfillAtomic`), and verified under 4-thread parallel ingestion.

All **242/242** automated tests across `ai-service` (`12/12`), `simulator-worker` (`10/10`), Spring Boot + isolated PostgreSQL 19 (`210/210`), and React Vitest (`10/10`) pass cleanly, all **5/5** frozen Model C SHA-256 digests are unchanged, and `V1`–`V6` remain untouched.

However, **Audit A** proved that the current single-shot `maxBackfillReevaluations = 1` cap is **insufficient for fragmented multi-batch physical delivery** (e.g., `0–20s`, `20–35s`, `35–50s`, `50–60s` arriving in separate delayed bursts): the first delayed burst (`20–35s`) consumes the sole backfill allowance while the window is still `35/60` (`REJECTED`), leaving the window permanently `REJECTED` even once `35–50s` and `50–60s` complete `60/60` samples within `180s`. Per audit constraints, the cap was **not** blindly increased; instead, the limitation and required finalization strategy are documented below.

---

## 2. Exact Current Repository State

- **Branch & `HEAD`:** `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Whitespace / Conflict Check (`git diff --check`):** Clean (0 warnings/errors).
- **Modified Tracked Files (`17` files):**
  - `ai-service/app/{model_engine.py, schemas.py, signal_processing.py}`
  - `ai-service/tests/{test_artifact_and_parity.py, test_fastapi_sidecar.py}`
  - `backend/src/main/java/com/somnisense/backend/ai/config/AiSchedulerProperties.java`
  - `backend/src/main/java/com/somnisense/backend/ai/service/SlidingWindowScheduler.java`
  - `backend/src/main/java/com/somnisense/backend/ingestion/dto/IngestionResult.java`
  - `backend/src/main/java/com/somnisense/backend/ingestion/service/IngestionService.java`
  - `backend/src/main/java/com/somnisense/backend/prediction/entity/{InferenceWindowJob.java, Prediction.java}`
  - `backend/src/main/java/com/somnisense/backend/prediction/repository/{InferenceWindowJobRepository.java, PredictionRepository.java}` *(plus `InferenceJobKind.java` untracked)*
  - `backend/src/main/java/com/somnisense/backend/prediction/service/{InferenceJobService.java, PredictionService.java}`
  - `backend/src/main/java/com/somnisense/backend/session/repository/MonitoringSessionRepository.java`
  - `backend/src/main/resources/application.properties`
  - `backend/src/test/java/com/somnisense/backend/simulation/SimulationMigrationV6AndFencingTest.java`
- **New Untracked Files:**
  - `backend/src/main/java/com/somnisense/backend/common/domain/SensorDataContract.java`
  - `backend/src/main/java/com/somnisense/backend/prediction/entity/InferenceJobKind.java`
  - `backend/src/main/resources/db/migration/V7__phase3a_late_data_and_backfill.sql`
  - `backend/src/test/java/com/somnisense/backend/ai/{Phase3aLateDataBackfillIntegrationTest.java, Phase3a1ClosureAuditIntegrationTest.java}`
  - `backend/src/test/java/com/somnisense/backend/ingestion/SensorDataContractAndIngestionTest.java`
  - `docs/qa/` (including Phase 3A & Phase 3A.1 reports)

---

## 3. Audit A — Fragmented Late-Data Delivery Findings

Verified in [Phase3a1ClosureAuditIntegrationTest.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/test/java/com/somnisense/backend/ai/Phase3a1ClosureAuditIntegrationTest.java):

| Scenario | Observed Behaviour | Assessment |
|---|---|---|
| 4-fragment delivery (`0–20s` -> `+70s` eval -> `20–35s` -> `35–50s` -> `50–60s`) | `0–20s` -> `REJECTED` (`backfillCount=0`); `20–35s` triggers 1st backfill (`35/60` -> `REJECTED`, `backfillCount=1`, `revision=2`); `35–50s` and `50–60s` persist cleanly (`60/60` in DB) but `backfillCount=1` blocks further backfill | **Insufficient for fragmented delivery** |
| Reverse-order catch-up (`50–60s` SpO2-only, then `10–60s`) | Single catch-up backfill transitions `REJECTED` -> `COMPLETED` (`backfillCount=1`) | **Safe** (single catch-up) |
| Duplicate / reconnect batch | `ON CONFLICT DO NOTHING` yields `accepted=0`, `duplicates=10`; no spurious backfill | **Safe** |
| Stale batch (`> 180s` after `windowEnd`) | `scheduleBackfillIfEligible` returns `0`; historical windows stay immutable | **Safe** |
| Channel-only (`SpO2`-only / `HR`-only) & partial-null late batches | Persisted as `NULL` on missing channel; merged per channel by `build_1hz_causal_grid_with_metadata` | **Safe** |

**Required Engineering Change (Before Multi-Fragment Hardware Bench Rollout):** Replace eager single-attempt consumption with either (a) a **coverage-readiness pre-check** (only enqueue/consume the Model C `BACKFILL` attempt once persisted readings inside `[windowStart, windowEnd)` reach `>= 48/60` distinct 1s buckets with `longest_gap <= 5s`), or (b) a **bounded debounce window** (`~10–15s` coalesce delay before backfill execution) paired with a higher bounded cap (e.g., `2–3`).

---

## 4. Audit B — Concurrent Backfill Safety & Source Fix

- **Defect Found & Fixed:** Read-then-insert (`findBySessionId...` -> `jobRepository.save`) inside `InferenceJobService.scheduleBackfillIfEligible` ran inside `IngestionService.ingest`'s `@Transactional` boundary and threw `DataIntegrityViolationException` when concurrent requests hit `ux_inference_jobs_session_model_window`.
- **Fix Applied:** Added native PostgreSQL upsert `InferenceWindowJobRepository.scheduleBackfillAtomic(...)` using `ON CONFLICT (session_id, model_version, window_start, window_end) DO UPDATE ... WHERE job_kind <> 'BACKFILL' AND status NOT IN ('RETRY_WAIT', 'CANCELLED')`.
- **Persistence Context & CAS Semantics:** `PredictionRepository.applyBoundedBackfillUpdate(...)` uses `@Modifying(clearAutomatically = true, flushAutomatically = true)` plus `WHERE id = :predictionId AND prediction_status = 'REJECTED' AND backfill_count < :maxBackfillReevaluations`, followed by `predictionRepository.findById(...)`, eliminating stale JPA EntityManager state while keeping `Prediction` `@Immutable` for normal JPA operations.
- **Verified Invariants:** 4-thread concurrent ingestion (`0` failures, `1` `BACKFILL` job), 2-thread concurrent `recordBackfillSuccess` (`1` winner, `revision=2`, `backfillCount=1`, UUID unchanged), `COMPLETED` / `NEEDS_REVIEW` / `ERROR` never overwritten, `BACKFILL` exhaustion never replaces `REJECTED` with `ERROR`, and `SIMULATED` lease/generation fencing untouched.

---

## 5. Audit C — C5 Deterministic Arrival Ordering

Verified in [test_artifact_and_parity.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/tests/test_artifact_and_parity.py) (`test_c5_deterministic_ordering_permutations_duplicates_and_conflicts`):
- Sort key `(measured_at ASC, received_at ASC, id ASC, input_index ASC)` yields bit-identical `(spo2, heart_rate, spo2_statuses, hr_statuses)` across 5 random permutations when `(measured_at, received_at, id)` uniquely identifies each reading.
- Delayed `received_at` updates win per channel within the same 1s bucket without wiping the sibling channel on `None`.
- Conflicting valid (`95.0`) vs out-of-model (`45.0`) in the same 1s bucket resolves `spo2` to `OUT_OF_MODEL_RANGE` while preserving `heart_rate=71.0` (`VALID_MODEL_INPUT`).
- **Intentional Order Sensitivity Documented:** Only when `measured_at`, `received_at`, AND `id` are all identical (synthetic/unkeyed duplicates) does `input_index` intentionally break the tie deterministically.
- Zero cross-second forward-fill (`np.nan` / `MISSING` preserved).

---

## 6. Audit D — Canonical Sensor Contract

- **Bounds Verified (Java `SensorDataContract` & Python `signal_processing.py` parity):**
  - `SpO2`: storage `[40.00, 100.00]`, Model C `[50.00, 100.00]`.
  - `HR`: storage `[20.00, 250.00]`, Model C `[30.00, 220.00]`.
  - `None`/`""`/`"-"` -> `MISSING`; `bool`/`NaN`/`±Inf`/non-numeric -> `MALFORMED` (HTTP `400` at Pydantic API boundary; `REJECT_INVALID_VALUES` if all buckets invalid); `<40` or `>100` (`SpO2`) / `<20` or `>250` (`HR`) -> `OUT_OF_PHYSICAL_STORAGE_RANGE`; `[40,50)` / `[20,30)` / `(220,250]` -> `OUT_OF_MODEL_RANGE`.
- **Single Out-of-Model Sample Rule:** Confirmed intentional and deterministic — any single resolved bucket inside `[windowStart, windowEnd)` in `OUT_OF_MODEL_RANGE` rejects the entire 60s window with `SPO2:OUT_OF_MODEL_RANGE` / `HR:OUT_OF_MODEL_RANGE`, blocking Model C inference (`0` `predict_observation` calls).
- **Operational Impact Documented:** Transient 1-second motion/probe spikes into `[40, 50)` % `SpO2` or `>220` BPM `HR` will reject the whole 60s window (and sliding neighbors covering that second) until Phase 3B/post-3A artifact filtering or spike-tolerance policy is defined.

---

## 7. Audit E — Migration, Repository & Model C Integrity

- `V1`–`V6`: **0 lines changed**.
- `V7__phase3a_late_data_and_backfill.sql`: Applied cleanly on fresh PostgreSQL 19.0; Hibernate `ddl-auto=validate` passed; all 4 `V7` CHECK constraints (`chk_predictions_revision_positive`, `chk_predictions_backfill_count_non_negative`, `chk_predictions_initial_quality_status`, `chk_inference_window_jobs_kind`) verified to reject invalid inserts.
- Model C SHA-256 digests (`5/5` exact match):
  - `feature_schema.json`: `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7`
  - `inference.py`: `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb`
  - `model_c_pipeline.joblib`: `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca`
  - `model_manifest.json`: `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418`
  - `model_metadata.json`: `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714`

---

## 8. Closure Verdict & Phase 3B Authorization

- **Phase 3A.1 Verdict:** **`PHASE 3A CLOSED WITH DOCUMENTED LIMITATIONS`**
- **Phase 3B Readiness:** **Authorized for Phase 3B software signal-quality engine development** (flatline/noise/drift gating in Python), because channel-wise aggregation (`C1`/`C2`), canonical domain bounds (`B9`), `V7` schema, and concurrent backfill safety are verified and sound. Physical hardware multi-fragment BLE rollout remains gated on addressing the documented 1-backfill fragmented-delivery limitation (Section 3) alongside Phases 3B/3C/3E.
