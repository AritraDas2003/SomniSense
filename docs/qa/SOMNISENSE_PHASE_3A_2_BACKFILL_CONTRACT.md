# SOMNISENSE — Phase 3A.2 Bounded Backfill & Coverage-Readiness Contract

**Baseline:** Branch `stage4/continuous-monitoring-simulator` (`HEAD 63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`)  
**Frozen Model Contract:** `phase7_model_c:1.0.0` (all 5 SHA-256 digests unchanged)  
**Quality Engine:** `phase3b_sqe:1.0.0` (`ai-service/app/sensor_quality.py`, authoritative)  
**Schema Migrations:** Flyway `V1`–`V8` unchanged (zero schema changes required)

---

## 1. Authoritative Scope & Separation of Responsibilities

1. **Java Coverage-Readiness Pre-Check** ([BackfillCoverageReadiness.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/BackfillCoverageReadiness.java)):
   - Runs strictly as a **scheduling gate** inside `InferenceJobService.scheduleBackfillIfEligible(...)` after `IngestionService.ingest(...)` commits a `SourceType.PHYSICAL` batch (`accepted > 0`).
   - Reuses canonical `SensorDataContract` bounds (`SpO2` model `[50.00, 100.00]`, storage `[40.00, 100.00]`; `HR` model `[30.00, 220.00]`, storage `[20.00, 250.00]`).
   - Does **not** duplicate Phase 3B flatline/noise/drift heuristics; Python `sensor_quality.py` remains the sole authoritative model eligibility gate.
2. **Source-Type Isolation:**
   - `SIMULATED`: keeps `3s` forward `graceLag`, zero automatic physical backfill.
   - `PHYSICAL`: keeps `10s` forward `physicalGraceLag`, coverage-readiness pre-check, single bounded backfill (`maxBackfillReevaluations = 1`), and `180s` `backfillMaxAge`.

---

## 2. Canonical Coverage-Readiness Criteria

For an eligible `[windowStart, windowEnd)` window (`windowDuration = 60s`, integer buckets `0 .. 59`):

1. **Deterministic Ordering:** Persisted readings in `[windowStart, windowEnd)` are sorted by `(measured_at ASC, received_at ASC, id ASC)` (lowercase RFC-4122 UUID string order, matching PostgreSQL `ORDER BY id ASC` and Python `str(r.id)`).
2. **Independent Channel-Wise 1 Hz Bucketing:**
   - `SpO2` and `heart_rate` are resolved independently per integer second bucket `floor(measured_at - windowStart)`.
   - `MISSING` (`null`) on one channel preserves both the sibling channel and any prior value on that channel in the same 1s bucket.
   - Non-missing samples update only that channel via deterministic last-write-wins within bucket `b`; duplicate reading keys are deduplicated at ingestion (`ux_sensor_readings_device_reading_key`), and multiple readings in the same second never count twice toward distinct 1s bucket coverage.
3. **Per-Channel Readiness Gates (BOTH channels must pass independently):**
   - `outOfModelBuckets == 0`: no unresolved `OUT_OF_MODEL_RANGE` bucket (`SpO2 in [40, 50)` or `HR in [20, 30) U (220, 250]`).
   - `validBuckets >= 48` (`validFraction >= 0.80` `VALID_MODEL_INPUT` distinct 1s buckets).
   - `longestMissingGapSeconds <= 5` (contiguous non-`VALID_MODEL_INPUT` interval inside `[0, 60)`).
4. **Canonical Gap Interaction (`0–20s`, `20–35s`, `35–50s`, `50–60s`):**
   - Contiguous `0–50s` has `50/60` valid buckets but leaves trailing seconds `[50..60)` missing (`longestGap = 10s > 5s`). Because Python `signal_processing.py` rejects any `> 5s` gap as `DEGRADED / SENSITIVITY_ONLY_GAP_10S`, readiness remains `false` until `50–60s` closes the gap (`60/60`), preventing premature backfill exhaustion.
   - If a 3rd fragment makes both `validBuckets >= 48/60` and `longestGap <= 5s` (e.g., `0–20s`, `20–35s`, `40–60s` = `55/60` with a `5s` gap `[35..40)`), readiness becomes `true` immediately at fragment 3 and executes the single bounded backfill, while fragment 4 (`35–40s`) never overwrites `COMPLETED`.

---

## 3. Recoverable Rejection Reason Contract (`BackfillEligibilityPolicy`)

A prediction window is eligible for backfill readiness inspection iff:
- `predictionStatus == PredictionStatus.REJECTED`
- `backfillCount < maxBackfillReevaluations` (`0 < 1`)
- `windowEnd >= effectiveNow - backfillMaxAge` (inclusive `<= 180s` age boundary; age computed at scheduling time against `receivedAt`)
- `qualityOverallStatus != "SENSOR_INTEGRITY_FAILURE"`
- Every `;`-delimited reason token in `qualityReasonCodes` / `errorMessage` (after optional `SPO2:` / `HR:` prefix) belongs strictly to missingness/coverage/gap reasons:
  - `REJECT_EMPTY`
  - `STALE_SENSOR_DATA`
  - `REJECT_GAP_DOMINATED_*`
  - `REJECT_INSUFFICIENT_COVERAGE_*`
  - `SENSITIVITY_ONLY_COVERAGE_*`
  - `SENSITIVITY_ONLY_GAP_*`
  - `SENSITIVITY_ONLY_DEGRADED_CHANNEL`

**Explicit Justification for `SENSITIVITY_ONLY_COVERAGE_*` and `SENSITIVITY_ONLY_GAP_*`:** When initial packets cover `50%–79%` (`30–47/60`s) or leave a `6–15s` gap, Phase 3A/3B classifies the window `PARTIAL_VALID` (`predictionStatus = REJECTED`, `inputQualityStatus = DEGRADED`, `overallStatus = DEGRADED_UNCERTAIN`). Those rejections result purely from missing telemetry and recover once late packets reach `>= 48/60` with `<= 5s` gap. All integrity/corruption/out-of-model/malformed codes (`OUT_OF_MODEL_RANGE`, `REJECT_INVALID_VALUES`, `SPO2_FLATLINE_SUSPECTED`, `HR_FLATLINE_SUSPECTED`, `JOINT_SIGNAL_FREEZE`, `PARTIAL_CHANNEL_FAILURE`, `EXCESSIVE_SIGNAL_NOISE`, `POSSIBLE_MOTION_ARTIFACT`, `SENSOR_DRIFT_SUSPECTED`, `QUALITY_ENGINE_INTERNAL_ERROR`) remain strictly excluded.

---

## 4. Concurrency, Transaction Isolation & Prediction Protection

1. **Post-Commit Scheduling (`TransactionSynchronization.afterCompletion(STATUS_COMMITTED)`):**
   - `IngestionService.ingest` commits valid `sensor_readings` first, then synchronously runs `InferenceJobService.scheduleBackfillIfEligible(...)` inside a dedicated `PROPAGATION_REQUIRES_NEW` transaction.
   - Guarantees: (a) backfill scheduling failures or races can never roll back committed `sensor_readings`; (b) when concurrent split fragments commit (`T1` `20–40s`, `T2` `40–60s`), the last committer is guaranteed under PostgreSQL `READ COMMITTED` to observe the committed union (`60/60`) cleanly.
2. **Atomic Job Upsert & CAS Prediction Update:**
   - `InferenceWindowJobRepository.scheduleBackfillAtomic` (`INSERT ... ON CONFLICT DO UPDATE WHERE job_kind <> 'BACKFILL' AND status NOT IN ('RETRY_WAIT', 'CANCELLED')`) guarantees at most one active `BACKFILL` job per window and zero interference with active `RETRY` jobs.
   - `PredictionRepository.applyBoundedBackfillUpdate` (`WHERE id = :predictionId AND prediction_status = 'REJECTED' AND backfill_count < :maxBackfillReevaluations`) preserves prediction UUID, `initial_input_quality_status`, `initial_error_message`, increments `revision` and `backfill_count`, and never mutates `COMPLETED`, `NEEDS_REVIEW`, or `ERROR`.
   - `BACKFILL` exhaustion in `InferenceJobService` never converts `REJECTED` into `PredictionStatus.ERROR`.

---

## 5. Non-Sensitive Observability (`BackfillObservability`)

Tracks both SLF4J structured events (session UUID, window `[start, end)`, bucket/gap summary, reason codes — zero patient identifiers, raw vital values, or credentials) and thread-safe atomic counters for all 9 lifecycle states:
`NOT_COVERAGE_READY`, `COVERAGE_READY`, `SCHEDULED`, `STARTED`, `COMPLETED`, `REJECTED_BY_QUALITY_ENGINE`, `EXPIRED`, `ALREADY_CONSUMED`, `SKIPPED_IMMUTABLE`.
