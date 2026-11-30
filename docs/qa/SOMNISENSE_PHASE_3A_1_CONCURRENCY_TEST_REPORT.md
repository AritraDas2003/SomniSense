# SOMNISENSE — Phase 3A.1 Concurrency & Regression Test Report

**Execution Date:** 2026-11-27  
**Database:** Isolated ephemeral `%TEMP%` PostgreSQL 19.0 (`127.0.0.1` ephemeral port, `somnisense_test_db`)

---

## 1. Full Automated Test Summary

| Suite | Command | Total | Passed | Failed | Errors | Skipped | Duration | Result |
|---|---|---:|---:|---:|---:|---:|---:|---|
| Python `ai-service` | `SomniSense\.venv\Scripts\python.exe -B -m pytest ai-service/tests -v` | 12 | 12 | 0 | 0 | 0 | 3.48 s | **PASS** |
| Python `simulator-worker` | `SomniSense\.venv\Scripts\python.exe -B -m pytest tests -v` | 10 | 10 | 0 | 0 | 0 | 4.73 s | **PASS** |
| Spring Boot `backend` | `backend\mvnw.cmd test -B` (ephemeral PG 19.0) | 210 | 210 | 0 | 0 | 0 | 83 s | **PASS** |
| React `frontend` | `npm test -- --run` (Vitest `5.1.2`) | 10 | 10 | 0 | 0 | 0 | 1.90 s | **PASS** |
| **Grand Total** | **All 4 service suites** | **242** | **242** | **0** | **0** | **0** | **—** | **PASS** |

---

## 2. Phase 3A.1 Concurrency, Fragmented Delivery & Constraint Cases

1. **`Phase3a1ClosureAuditIntegrationTest.auditA_fragmentedFourBatchDeliveryDemonstratesOneBackfillLimitationAndEdgeCases`**
   - Verified `0–20s` -> `+70s` `REJECTED` (`backfillCount=0`), `20–35s` -> `BACKFILL` -> `35/60` (`REJECTED`, `backfillCount=1`, `revision=2`), and `35–50s` + `50–60s` persistence (`60/60` readings in DB) blocked by `maxBackfillReevaluations=1`.
   - Verified reverse-order catch-up (`50–60s` SpO2-only + `10–60s`), duplicate reconnect idempotency (`0` accepted, `10` duplicates), and stale `>180s` rejection (`scheduleBackfillIfEligible == 0`).

2. **`Phase3a1ClosureAuditIntegrationTest.auditB_concurrentIngestionAndBackfillRespectAllUniquenessAndProtectionInvariants`**
   - Launched 4 synchronized threads calling `IngestionService.ingest` simultaneously on the same `PHYSICAL` session with overlapping late windows (`[10..22)`, `[22..34)`, `[34..46)`, `[46..58)`): **4/4** succeeded (`12` accepted each, `0` `DataIntegrityViolationException`s, `1` `BACKFILL` job created via `scheduleBackfillAtomic`).
   - Launched 2 synchronized threads calling `InferenceJobService.recordBackfillSuccess` simultaneously on the same `REJECTED` prediction: **strictly 1** won (`updatedA ^ updatedB == true`), `backfillCount == 1`, `revision == 2`, original UUID preserved.
   - Confirmed `NEEDS_REVIEW` and `ERROR` predictions are never overwritten (`isCreated() == false`, status unchanged).

3. **`Phase3a1ClosureAuditIntegrationTest.auditE_v7ConstraintsRejectInvalidRevisionBackfillQualityAndJobKind`**
   - Confirmed PostgreSQL `V7` CHECK constraints reject `revision = 0`, `backfill_count = -1`, `initial_input_quality_status = 'BOGUS'`, and `job_kind = 'UNKNOWN'` with `DataIntegrityViolationException`.

4. **`test_c5_deterministic_ordering_permutations_duplicates_and_conflicts`** (`ai-service/tests/test_artifact_and_parity.py`)
   - Verified bit-identical 1 Hz grid output across 5 random input permutations, `received_at` & `id` tie-breaking, partial-null delayed channel merges, conflicting valid vs `45.0` out-of-model resolution, `input_index` fallback on identical `(measured_at, received_at, id)`, and zero cross-second forward-fill.
