# SOMNISENSE — Phase 3A.2 Implementation Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3A-2-IMPL-REPORT |
| **Date** | 2026-11-28 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Read-Only Prototype** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense` (untouched; latest app source file remains `2026-11-24`) |
| **Branch / Base HEAD** | `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Frozen Model Contract** | `phase7_model_c:1.0.0` (5/5 SHA-256 digests unchanged) |
| **Migrations Touched** | None (`V1`–`V8` unchanged; zero schema changes needed) |
| **Host Protected Services** | `PEMHTTPD-x64 = Running`, `postgresql-x64-19 = Stopped` (untouched) |
| **Phase 3A.2 Verdict** | **`PHASE 3A.2 PASS`** *(software remediation complete; synthetic & parity-verified — not a claim of physical hardware compatibility)* |

---

## 1. Root-Cause Analysis & Baseline Reproduction

Baseline reproduction was confirmed on unmodified code by executing `Phase3a1ClosureAuditIntegrationTest.auditA_fragmentedFourBatchDeliveryDemonstratesOneBackfillLimitationAndEdgeCases` against isolated ephemeral PostgreSQL 19.0 (`3/3` passing prior to edits):

1. **Trigger & Transaction Path:**
   - `IngestionService.ingest(IngestReadingsRequest)` (`@Transactional`) inserted `sensor_readings` and unconditionally called `InferenceJobService.scheduleBackfillIfEligible(...)` inside the same outer `@Transactional` scope when `deviceType == PHYSICAL && accepted > 0`.
   - `InferenceJobService.scheduleBackfillIfEligible(...)` ran `PredictionRepository.findRejectedOverlappingForBackfill(...)` and immediately invoked `InferenceWindowJobRepository.scheduleBackfillAtomic(...)` for every overlapping `REJECTED` window without inspecting persisted coverage, longest missing gap, or unresolved out-of-model status in `sensor_readings`.
   - Consequently, in the four-batch scenario (`0–20s` -> initial `REJECTED`, `20–35s` -> `35/60`, `35–50s` -> `50/60`, `50–60s` -> `60/60`), batch `20–35s` eagerly scheduled and consumed `backfill_count = 1` on `35/60` (`REJECTED`), stranding batches `35–50s` and `50–60s` permanently in `REJECTED` even though all `60/60` readings resided in PostgreSQL.
2. **Additional Concurrency Visibility Risk Addressed:**
   - Under PostgreSQL default `READ COMMITTED` isolation, if two parallel ingestion transactions commit split halves simultaneously (`T1` inserting `20–40s` and `T2` inserting `40–60s`) before either finishes, evaluating readiness *before* commit inside `T1`/`T2` prevents either transaction from seeing the other's committed union (`60/60`). Moving scheduling to Spring's post-commit `TransactionSynchronization.afterCompletion(STATUS_COMMITTED)` + `PROPAGATION_REQUIRES_NEW` ensures the last committer always observes the committed union cleanly and backfill scheduling can never roll back committed `sensor_readings`.

---

## 2. Final Design Implemented

### 2.1 Channel-Wise Coverage-Readiness Algorithm (`BackfillCoverageReadiness`)
- Implemented in [BackfillCoverageReadiness.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillCoverageReadiness.java) reusing [SensorDataContract.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/common/domain/SensorDataContract.java):
  - Deterministic ordering: `(measured_at ASC, received_at ASC, id ASC)` using RFC-4122 UUID string order (matching PostgreSQL `ORDER BY id ASC` and Python `str(r.id)` in `signal_processing.py`).
  - Independent per-channel 1 Hz bucketing across `[windowStart, windowEnd)` (`60` integer 1-second buckets): `MISSING` (`null`) never clears an existing value or domain status on that channel or the sibling channel; non-missing values update that channel last-write-wins. Multiple readings mapping to the same integer second count as at most `1` valid bucket.
  - Per-channel readiness requires ALL THREE conditions independently on both `SpO2` and `HR`:
    1. `outOfModelBuckets == 0` (no unresolved `OUT_OF_MODEL_RANGE` bucket in `[windowStart, windowEnd)`).
    2. `validBuckets >= 48` (`validFraction >= 0.80` of `VALID_MODEL_INPUT` buckets).
    3. `longestMissingGapSeconds <= 5` (longest contiguous non-valid interval in `[0, 60)`).
- Notice on contiguous `0–50s` (`35–50s` arrival): `validBuckets = 50 >= 48`, but missing `[50..60)` is a `10s` gap (`> 5s`), which Python `signal_processing.py` rejects as `DEGRADED / SENSITIVITY_ONLY_GAP_10S`. Enforcing `longestGap <= 5s` holds backfill until `50–60s` closes the gap (`60/60`), avoiding wasted consumption; when a 3rd fragment makes both `validBuckets >= 48` and `longestGap <= 5s` (e.g., `0–20s`, `20–35s`, `40–60s` = `55/60`, `gap = 5s`), backfill fires immediately at fragment 3 and fragment 4 (`35–40s`) never overwrites `COMPLETED`.

### 2.2 Eligible Rejection Reason Contract (`BackfillEligibilityPolicy`)
- Implemented in [BackfillEligibilityPolicy.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillEligibilityPolicy.java).
- Rejects `SENSOR_INTEGRITY_FAILURE` and requires every `;`-delimited reason token (after optional `SPO2:` / `HR:` prefix) to belong strictly to recoverable coverage/missingness/gap reasons: `REJECT_EMPTY`, `STALE_SENSOR_DATA`, `REJECT_GAP_DOMINATED_*`, `REJECT_INSUFFICIENT_COVERAGE_*`, `SENSITIVITY_ONLY_COVERAGE_*`, `SENSITIVITY_ONLY_GAP_*`, `SENSITIVITY_ONLY_DEGRADED_CHANNEL`.
- Explicitly preserves exclusion of `OUT_OF_MODEL_RANGE`, `REJECT_INVALID_VALUES`, `SPO2_FLATLINE_SUSPECTED`, `HR_FLATLINE_SUSPECTED`, `JOINT_SIGNAL_FREEZE`, `PARTIAL_CHANNEL_FAILURE`, `EXCESSIVE_SIGNAL_NOISE`, `POSSIBLE_MOTION_ARTIFACT`, `SENSOR_DRIFT_SUSPECTED`, and `QUALITY_ENGINE_INTERNAL_ERROR`.

### 2.3 Bounded Scheduling, Concurrency, O(1) Queries & Observability
- **Bounded Policy Unchanged:** `maxBackfillReevaluations = 1`, `backfillMaxAge = 180s`, `physicalGraceLag = 10s`, `graceLag = 3s` (`SIMULATED` untouched).
- **Zero N+1 Query Design:** `PredictionRepository.findOverlappingForBackfillInspection` runs `1` bounded indexed query overlapping `[minMeasuredAt, maxMeasuredAt]`; only if `>= 1` recoverable in-age `REJECTED` candidates exist does `SensorReadingRepository.findChannelSliceOrdered` execute `1` projection query across `[overallMinStart, overallMaxEnd)` using V4 index `ix_sensor_readings_session_measured`.
- **Observability:** [BackfillObservability.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillObservability.java) records non-sensitive structured logs and counters for all 9 states (`NOT_COVERAGE_READY`, `COVERAGE_READY`, `SCHEDULED`, `STARTED`, `COMPLETED`, `REJECTED_BY_QUALITY_ENGINE`, `EXPIRED`, `ALREADY_CONSUMED`, `SKIPPED_IMMUTABLE`).

---

## 3. Exact Files Created / Modified in Phase 3A.2

### Created Production & Test Files
- [BackfillCoverageReadiness.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillCoverageReadiness.java)
- [BackfillEligibilityPolicy.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillEligibilityPolicy.java)
- [BackfillObservability.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillObservability.java)
- [BackfillCoverageReadinessAndPolicyTest.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/test/java/com/somnisense/backend/prediction/BackfillCoverageReadinessAndPolicyTest.java)
- [Phase3a2FragmentedDeliveryIntegrationTest.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/test/java/com/somnisense/backend/ai/Phase3a2FragmentedDeliveryIntegrationTest.java)
- [test_phase3a2_readiness_parity.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/tests/test_phase3a2_readiness_parity.py)
- [SOMNISENSE_PHASE_3A_2_BACKFILL_CONTRACT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3A_2_BACKFILL_CONTRACT.md)
- [SOMNISENSE_PHASE_3A_2_IMPLEMENTATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3A_2_IMPLEMENTATION_REPORT.md)
- [SOMNISENSE_PHASE_3A_2_FRAGMENTED_DELIVERY_TEST_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3A_2_FRAGMENTED_DELIVERY_TEST_REPORT.md)

### Modified Existing Files
- [IngestionService.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/ingestion/service/IngestionService.java) (post-commit `TransactionSynchronization.afterCompletion(STATUS_COMMITTED)` dispatch)
- [InferenceJobService.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/InferenceJobService.java) (O(1) batched readiness & eligibility inspection in `PROPAGATION_REQUIRES_NEW` + observability)
- [PredictionRepository.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/repository/PredictionRepository.java) (`findOverlappingForBackfillInspection`)
- [SensorReadingRepository.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/reading/repository/SensorReadingRepository.java) (`ChannelReadingSlice` + `findChannelSliceOrdered`)
- [SlidingWindowScheduler.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/ai/service/SlidingWindowScheduler.java) (`STARTED` / `SKIPPED_IMMUTABLE` / `ALREADY_CONSUMED` backfill observability)
- [Phase3a1ClosureAuditIntegrationTest.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/test/java/com/somnisense/backend/ai/Phase3a1ClosureAuditIntegrationTest.java) & [Phase3aLateDataBackfillIntegrationTest.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/test/java/com/somnisense/backend/ai/Phase3aLateDataBackfillIntegrationTest.java) *(updated the two pre-3A.2 assertions that explicitly asserted premature `< 48/60` backfill consumption)*

---

## 4. Model C SHA-256 Integrity

Verified via `Get-FileHash -Algorithm SHA256 ai-service\artifacts\model_c\*`:
- `feature_schema.json`: `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`
- `inference.py`: `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`
- `model_c_pipeline.joblib`: `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`
- `model_manifest.json`: `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`
- `model_metadata.json`: `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714`

---

## 5. Known Limitations & Hardware-Readiness Implications

1. **Trailing Gap Behavior Under Contiguous Delivery (`0–50s`):** Under strict canonical `longestGap <= 5s`, contiguous `0–50s` leaves `[50..60)` (`10s`) open so the sole backfill waits for `50–60s` (verified against Python `assess_window_quality` returning `SENSITIVITY_ONLY_GAP_10S`). This maximizes `VALID` recovery within a single backfill (`maxBackfillReevaluations = 1`).
2. **Real Hardware BLE Capture Not Executed:** Phase 3A.2 validation used deterministic synthetic Java/PostgreSQL tests, local HTTP sidecar stubs mirroring `sensor_quality.py`, and direct Python `ModelCEngine` parity tests. Real physical hardware BLE capture replay remains blocked on **Phase 3E**, and independent external clinical PSG validation/calibration remains blocked on **Phase 3D**.
