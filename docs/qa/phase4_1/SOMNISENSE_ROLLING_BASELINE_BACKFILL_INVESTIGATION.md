# SOMNISENSE — Phase 4.1 Rolling-Baseline Context & Backfill Investigation (`AUD-005`)

| Field | Verified Value |
|---|---|
| **Audited Contracts** | [PredictionRepository.java](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/repository/PredictionRepository.java#L77-L86), [InferenceJobService.java](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/InferenceJobService.java#L132-L240), [signal_processing.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L373-L458) |
| **Deterministic Tests** | [test_phase41_rolling_baseline_backfill.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/tests/test_phase41_rolling_baseline_backfill.py), [Phase41RollingBaselineBackfillAuditTest.java](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/test/java/com/somnisense/backend/ai/Phase41RollingBaselineBackfillAuditTest.java) |
| **Final AUD-005 Classification** | **`UNRESOLVED` *(Documented Architectural Trade-Off — Preserved Intentionally Under Bounded-Backfill Contract)*** |

---

## 1. Mechanism & Code Findings

1. **Overlap Query Scope (`PredictionRepository.java:77-86`):** `findOverlappingForBackfillInspection` matches only predictions whose 60-second `[windowStart, windowEnd)` evaluation window intersects `[minMeasuredAt, maxMeasuredAt]` (`p.windowEnd > :minMeasuredAt AND p.windowStart <= :maxMeasuredAt`). Late readings arriving exclusively inside `[windowStart - 300s, windowStart)` do not trigger backfill inspection.
2. **Context Dependency of Rolling-Baseline Features (`signal_processing.py:373-458`):** `StreamingRollingBaseline` requires `>= 240` valid `SpO2` samples inside the `300 s` lookback plus `>= 60` consecutive valid seconds after any gap `> 5 s`. If unmet, `spo2_rolling_baseline` and `spo2_max_desaturation_depth` are both `np.nan`.
3. **Stage 3A Coverage Independence (`sensor_quality.py:311-322`):** `assess_window_quality` enforces `>= 48/60` valid coverage and `longest_gap <= 5 s` strictly on `[300, 360)`. Whenever the 60 s window itself is `VALID` (`48..60/60`), `assess_window_quality` marks it **`TRUSTWORTHY / VALID`** even if `[0, 300)` has zero or `< 240` baseline samples!
4. **Silent `SimpleImputer(median)` Substitution (`model_metadata.json:24-25`):** Frozen Model C replaces missing `spo2_rolling_baseline` with **`95.0%`** and `spo2_max_desaturation_depth` with **`3.0%`** and immediately persists an immutable **`COMPLETED` or `NEEDS_REVIEW`** prediction (`revision = 1`, `backfillCount = 0`).

---

## 2. Verification Proof Across All Cases

- **Case A (Late Data Exclusively Inside `300 s` Context `[0, 240)` while `[300, 360)` is Already `COMPLETED`):** `Phase41RollingBaselineBackfillAuditTest` verified against PostgreSQL 19 that `[300, 360)` was persisted `COMPLETED` (`0.180000`, `revision=1`) when context was absent, and subsequent arrival of `[0, 240)` did **not** trigger `BACKFILL` jobs or mutate `[300, 360)`. `test_phase41_rolling_baseline_backfill.py` simultaneously proved that frozen Model C emits different scores on identical `[300, 360)` waveforms when `[0, 300)` is missing/partial vs `98.5%` vs `91.5%` true baseline.
- **Case B (Late Data Inside `300 s` Context while Target `[240, 300)` Was `REJECTED`):** Context-only packets `[0, 240)` do not raise `[240, 300)` coverage above `48/60`; only subsequent arrival of `[240, 300)` triggers single-shot `BACKFILL` (`REJECTED -> COMPLETED`, `backfillCount=1`, `revision=2`) while completed downstream `[300, 360)` remains strictly immutable.

---

## 3. Architectural Decision (No Contract Alteration Authorized)

- **Why We Did Not Modify the Overlap Query or Reject Startup Windows:**
  1. Rejecting any window with `< 240` prior baseline samples would silence the first **4–5 minutes (`240–300 s`)** of every new monitoring session and post-dropout recovery, breaking expected real-time onset monitoring.
  2. Allowing late context bursts to overwrite already-`COMPLETED` or `NEEDS_REVIEW` rows violates **prediction immutability** (`PredictionRepository.applyBoundedBackfillUpdate` strictly gates `prediction_status = 'REJECTED'`).
- **Recommendation:** Keep the bounded-backfill contract untouched for MCA submission and disclose explicitly that early-session (`< 300 s`) or post-outage baseline recovery windows temporarily rely on training medians (`95.0% / 3.0%`). Future `v2.0` (`P3`) should record a `baseline_imputed` boolean flag on prediction telemetry for operator transparency.
