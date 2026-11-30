# SOMNISENSE — Phase 3A Canonical Sensor Data Contract

**Baseline:** Branch `stage4/continuous-monitoring-simulator` (`HEAD 63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`)  
**Frozen Model Contract:** `phase7_model_c:1.0.0` (all 5 artifact SHA-256 hashes unchanged)  
**Authoritative Modules:**
- Backend Java: `backend/src/main/java/com/somnisense/backend/common/domain/SensorDataContract.java`
- Python AI Sidecar: `ai-service/app/signal_processing.py`

---

## 1. Purpose and Scope

Phase 3A establishes a unified, cross-service sensor data contract across Spring Boot (`IngestionService`), PostgreSQL (`sensor_readings`, `predictions`), and the Python FastAPI Model C sidecar (`signal_processing.py`, `model_engine.py`) prior to Phase 3B (signal plausibility) and hardware integration.

Out of scope for Phase 3A: flatline/stuck-sensor detection, noise/drift classification, Model C retraining/calibration/threshold changes, and hardware drivers.

---

## 2. Canonical Domain Classifications and Bounds

Every channel (`spo2` in `%`, `heart_rate` in BPM) is classified independently into one of five states:

| Domain State | SpO2 Rule (`%`) | Heart Rate Rule (`BPM`) | Ingestion Behaviour | Model C Behaviour |
|---|---|---|---|---|
| `MISSING` | `null` / `""` / `"-"` | `null` / `""` / `"-"` | Accepted; stored as SQL `NULL` (never coerced to `0`) | Excluded from that channel's bucket without wiping sibling channel or prior value in same 1s bucket; no cross-bucket forward-fill |
| `MALFORMED` | Non-numeric, `bool`, `NaN`, `±Inf` | Non-numeric, `bool`, `NaN`, `±Inf` | Rejected at JSON deserialization (`400`) | Classified `MALFORMED` (unit layer) / rejected `400` at API boundary; if all buckets malformed/out-of-storage, emits `REJECT_INVALID_VALUES` (never `REJECT_EMPTY`) |
| `OUT_OF_PHYSICAL_STORAGE_RANGE` | `< 40.00` or `> 100.00` | `< 20.00` or `> 250.00` | Rejected per reading (`SPO2_OUT_OF_RANGE` / `HEART_RATE_OUT_OF_RANGE`) | Never enters `1 Hz` grid (`np.nan`); all-invalid channel emits `REJECT_INVALID_VALUES` |
| `OUT_OF_MODEL_RANGE` | `[40.00, 50.00)` | `[20.00, 30.00)` or `(220.00, 250.00]` | Accepted and stored cleanly (`IngestionResult.outOfModelRange` incremented) | Blocks Model C inference immediately with explicit `OUT_OF_MODEL_RANGE` (`SPO2:OUT_OF_MODEL_RANGE` / `HR:OUT_OF_MODEL_RANGE`); never falls back to `REJECT_EMPTY` or `NORMAL` |
| `VALID_MODEL_INPUT` | `[50.00, 100.00]` | `[30.00, 220.00]` | Accepted and stored (`BigDecimal` scale 2) | Eligible for `1 Hz` grid and `VALID` quality evaluation (`>= 80%` coverage and `longest_gap <= 5s` on both channels) |

> [!IMPORTANT]
> Storage bounds `[40, 100]` / `[20, 250]` are preserved so extreme physiological values (such as **B9: SpO2 = 45%**) are retained in PostgreSQL for clinician audit rather than discarded before inspection, while Model C strict domain gating (`[50, 100]` / `[30, 220]`) explicitly blocks out-of-domain inference.

---

## 3. Channel-Wise 1 Hz Aggregation Rules (`build_1hz_causal_grid_with_metadata`)

1. Input readings are sorted deterministically by `(measured_at ASC, received_at ASC, id ASC, input_index ASC)`.
2. Each reading with `context_start <= measured_at < window_end` maps to integer 1s bucket `floor(measured_at - context_start)` in `[0, 359]`.
3. Within a single 1s bucket `b`:
   - `spo2` and `heart_rate` are resolved **independently per channel**.
   - A `MISSING` (`None`) value on one channel leaves that channel's existing value, domain status, and provenance in bucket `b` completely intact (**fixes C1 & C2 partial-null clobbering**).
   - A non-missing value (`VALID_MODEL_INPUT`, `OUT_OF_MODEL_RANGE`, `OUT_OF_PHYSICAL_STORAGE_RANGE`, `MALFORMED`) overwrites only that channel in bucket `b` via deterministic last-write-wins.
4. Across distinct 1s buckets (`b` vs `b + 1`), unobserved seconds remain `np.nan` (`MISSING`). **Zero forward-fill** or synthetic interpolation occurs across buckets.

---

## 4. Channel & Window Quality Precedence

Across the 60-second evaluation slice (`[window_start, window_end)`, indices `[300, 360)`):

1. Any resolved bucket with `OUT_OF_MODEL_RANGE` -> `quality_state = "OUT_OF_MODEL_RANGE"`, `rejection_reason = "OUT_OF_MODEL_RANGE"` (combined: `SPO2:OUT_OF_MODEL_RANGE` / `HR:OUT_OF_MODEL_RANGE`).
2. Zero valid samples (`valid_samples == 0`):
   - `out_of_physical_samples + malformed_samples > 0` -> `INVALID_INPUT` / `REJECT_INVALID_VALUES`
   - Otherwise -> `EMPTY` / `REJECT_EMPTY`
3. `longest_gap_seconds > 15` -> `GAP_DOMINATED` / `REJECT_GAP_DOMINATED_<N>S`
4. `valid_fraction < 0.50` -> `INSUFFICIENT` / `REJECT_INSUFFICIENT_COVERAGE_<N>PCT`
5. `valid_fraction < 0.80` or `longest_gap_seconds > 5` -> `PARTIAL_VALID` / `SENSITIVITY_ONLY_*` (`DEGRADED` combined)
6. Otherwise -> `VALID` / `NONE_ELIGIBLE` (only `VALID` windows execute `predict_proba`)

---

## 5. Source-Aware Grace Lag & Bounded Late-Data Policy

| Policy Rule | `SIMULATED` Session | `PHYSICAL` Session | Config Key / Enforcement |
|---|---|---|---|
| Forward evaluation grace lag | `3s` | `10s` | `somnisense.ai.scheduler.grace-lag` / `somnisense.ai.scheduler.physical-grace-lag` |
| Automatic late-data backfill | Disabled | Enabled (`<= 1` re-evaluation per window) | `IngestionService` checks `SourceType.PHYSICAL`; `somnisense.ai.scheduler.max-backfill-reevaluations=1` |
| Eligible backfill target state | None | `PredictionStatus.REJECTED` overlapping ingested `[minMeasuredAt, maxMeasuredAt]` | `PredictionRepository.findRejectedOverlappingForBackfill` |
| Maximum age for backfill | N/A | `180s` (`windowEnd >= receivedAt - 180s`) | `somnisense.ai.scheduler.backfill-max-age=180s` |
| Immutable prediction statuses | All | `COMPLETED`, `NEEDS_REVIEW`, `ERROR` never modified | DB CAS check `prediction_status = 'REJECTED' AND backfill_count < 1` |
| Duplicate predictions allowed | Never | Never | Existing UUID row updated via CAS; `ux_predictions_session_model_window` untouched; `revision` incremented; `initial_*` preserved |
| Backfill failure handling | N/A | Does not overwrite `REJECTED` with `ERROR` | `InferenceJobService` leaves `REJECTED` intact on `BACKFILL` exhaustion |
