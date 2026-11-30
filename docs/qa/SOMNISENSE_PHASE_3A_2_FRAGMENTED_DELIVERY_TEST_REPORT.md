# SOMNISENSE — Phase 3A.2 Fragmented Delivery, Concurrency & Regression Test Report

**Execution Date:** 2026-11-28  
**Environment:** Windows 11, Java `21.0.13`, Python `3.14.10`, isolated ephemeral `%TEMP%` PostgreSQL `19.0` (`somnisense_test_db`), Node `v26.13.1` / Vitest `5.1.2`

---

## 1. Full Regression Suite Summary (`263 / 263` Passed)

All four service suites plus ESLint and Vite builds were executed after the final source edits:

| Suite / Check | Total | Passed | Failed | Errors | Skipped | Duration | Result |
|---|---:|---:|---:|---:|---:|---:|---|
| Python `ai-service/tests` (`pytest -v`) | 20 | 20 | 0 | 0 | 0 | 2.67 s | **PASS** |
| Python `simulator-worker/tests` (`pytest -v`) | 10 | 10 | 0 | 0 | 0 | 4.90 s | **PASS** |
| Spring Boot `backend` (`mvnw.cmd test -B`, PG `19.0`, Flyway `V1`–`V8`) | 221 | 221 | 0 | 0 | 0 | 58.219 s | **PASS** |
| React `frontend` (`vitest run --run`) | 12 | 12 | 0 | 0 | 0 | 4.27 s | **PASS** |
| React `eslint .` | — | — | 0 | 0 | — | — | **PASS** |
| React `vite build` (MOCK & `--mode production` LIVE) | 2 | 2 | 0 | 0 | — | 1.10 s / 0.655 s | **PASS** |
| **Grand Total Automated Tests** | **263** | **263** | **0** | **0** | **0** | **—** | **PASS** |

---

## 2. Fragmented-Delivery Test Matrix Results (Tests A–F + Python Parity)

| Matrix Case | Verification Scope & Suite | Observed Result | Status |
|---|---|---|---|
| **Baseline Reproduction** | `Phase3a1ClosureAuditIntegrationTest.auditA` (pre-edit run, PG `19.0`) | `0–20s -> REJECTED`, `20–35s` burned `backfillCount=1`, `35–50s` + `50–60s` stranded in `REJECTED` | **REPRODUCED** |
| **Test A (Contiguous 4-Batch)** | `Phase3a2FragmentedDeliveryIntegrationTest.testA` | `0–20s -> REJECTED (backfillCount=0)`, `20–35s -> NOT_COVERAGE_READY (0)`, `35–50s -> NOT_COVERAGE_READY (gap=10s > 5s, 0)`, `50–60s -> COMPLETED / TRUSTWORTHY (backfillCount=1, revision=2, UUID preserved)` | **PASS** |
| **Test A (Gap-Compliant 4-Batch)** | `Phase3a2FragmentedDeliveryIntegrationTest.testA` | `0–20s -> REJECTED`, `20–35s -> 0`, `40–60s` (`55/60`, `5s` gap `[35..40)`) `-> COMPLETED (backfillCount=1, revision=2)`, subsequent `35–40s ->` never overwrites `COMPLETED` | **PASS** |
| **Test B (Readiness Boundaries)** | `BackfillCoverageReadinessAndPolicyTest` | `47/60` (`NOT READY`), `48/60 maxGap<=5s` (`READY`), `49/60` (`READY`), `48/60` vs `47/60` (`NOT READY`), `SpO2 55/60 & HR 50/60` (`READY`), `60/60 vs 35/60` (`NOT READY`), `45/60 vs 60/60` (`NOT READY`), `48/60` & `50/60` with `6s` gap (`NOT READY`), `0/60` (`NOT READY`), duplicate bucket deduplication (`39 != 48`), partial-null merge, unresolved `45%` holdback & same-bucket override | **PASS** |
| **Test C (Ordering & Channels)** | `Phase3a2FragmentedDeliveryIntegrationTest.testC` | Initial `0–15s`, `15–60s` SpO2-only (`NOT READY`), reverse HR `59..30` (`NOT READY`), duplicate `15–60s` (`accepted=0, dup=45`), shuffled partial-null `15–30s` HR reconnect -> `COMPLETED (backfillCount=1)` | **PASS** |
| **Test D (Backfill Age `180s`)** | `Phase3a2FragmentedDeliveryIntegrationTest.testD` | `100s` (`SCHEDULED`), exact `180.000s` cutoff (`SCHEDULED`, inclusive `windowEnd >= effectiveNow - 180s`), `180s + 1ms` (`0` scheduled, `EXPIRED` logged, zero historical scan) | **PASS** |
| **Test E (Immutability & Integrity)** | `Phase3a2FragmentedDeliveryIntegrationTest.testE` + `PolicyTest` | `COMPLETED`/`NEEDS_REVIEW`/`ERROR` immutable; `OUT_OF_MODEL_RANGE`, `EXCESSIVE_SIGNAL_NOISE`, `FLATLINE`, `DRIFT`, `MOTION_ARTIFACT`, `REJECT_INVALID_VALUES` excluded; unresolved `45% SpO2` held back until same-bucket `95%` correction; `SIMULATED` isolated | **PASS** |
| **Test F (Concurrency & Split Union)** | `Phase3a2FragmentedDeliveryIntegrationTest.testF` + `auditB` | Parallel synchronized `20–40s` + `40–60s` on `0–20s REJECTED` window: `40/40` readings committed (`0` rollbacks), post-commit union `60/60` detected, strictly `1` `BACKFILL` job, strictly `1` backfill execution, UUID unchanged, `revision=2`; `REJECTED_BY_QUALITY_ENGINE` observed on AI rejection | **PASS** |
| **Python Model C / SQE Parity** | `ai-service/tests/test_phase3a2_readiness_parity.py` | Real frozen `ModelCEngine` + `assess_window_quality` match Java readiness on 4-batch sequences (`REJECT_GAP_DOMINATED_40S -> 25S -> SENSITIVITY_ONLY_GAP_10S -> TRUSTWORTHY`), gap-5s recovery, `47/60` (`False`), `48/60 gap=5s` (`True`), `48/60 vs 47/60` (`False`), `48/60 gap=6s` (`False`) | **PASS** |

---

## 3. Performance & Query-Count Measurements (1, 10, 50 Active Sessions)

Measured inside `Phase3a2FragmentedDeliveryIntegrationTest.measureQueryCountsAndLatencyAcross1And10And50ActiveSessions` using Hibernate `SessionFactory.getStatistics()` (`getPrepareStatementCount()`) and `System.nanoTime()` against live isolated PostgreSQL 19.0:

| Active Sessions | Partial Ingestion Latency (`ms`) | Partial Ingestion JPA Statements | Readiness Check Latency (`ms`) | Readiness Check SQL Statements | `DashboardService.getSummary()` Latency (`ms`) | Dashboard SQL Statements |
|---:|---:|---:|---:|---:|---:|---:|
| **1** | `5 ms` | `7` | `2.694 ms` (`2694 us`) | `3` | `28 ms` | `8` |
| **10** | `9 ms` | `7` | `2.799 ms` (`2799 us`) | `3` | `10 ms` | `9` |
| **50** | `11 ms` | `7` | `3.092 ms` (`3092 us`) | `3` | `15 ms` | `9` |

All query counts remain strictly **O(1)** (`readinessStmts = 3`, `partialJpaStmts = 7`, `dashStmts = 8..9`) across 1, 10, and 50 active sessions with zero N+1 scans.

---

## 4. Machine-Readable Evidence Summary

```json
{
  "phase": "3A.2",
  "verdict": "PHASE 3A.2 PASS",
  "date": "2026-11-28",
  "gitBranch": "stage4/continuous-monitoring-simulator",
  "gitHead": "63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5",
  "migrationsModified": false,
  "modelCHashesVerified": 5,
  "suites": {
    "aiServicePytest": {"total": 20, "passed": 20, "failed": 0, "skipped": 0, "durationSec": 2.67},
    "simulatorWorkerPytest": {"total": 10, "passed": 10, "failed": 0, "skipped": 0, "durationSec": 4.90},
    "backendMavenPostgres19": {"total": 221, "passed": 221, "failed": 0, "errors": 0, "skipped": 0, "durationSec": 58.219},
    "frontendVitest": {"total": 12, "passed": 12, "failed": 0, "skipped": 0, "durationSec": 4.27},
    "frontendEslint": {"exitCode": 0},
    "frontendViteBuildMock": {"exitCode": 0, "durationSec": 1.10},
    "frontendViteBuildLive": {"exitCode": 0, "durationSec": 0.655}
  },
  "benchmarkActiveSessions": [
    {"sessions": 1, "partialIngestMs": 5, "partialJpaStmts": 7, "readinessUs": 2694, "readinessStmts": 3, "dashMs": 28, "dashStmts": 8},
    {"sessions": 10, "partialIngestMs": 9, "partialJpaStmts": 7, "readinessUs": 2799, "readinessStmts": 3, "dashMs": 10, "dashStmts": 9},
    {"sessions": 50, "partialIngestMs": 11, "partialJpaStmts": 7, "readinessUs": 3092, "readinessStmts": 3, "dashMs": 15, "dashStmts": 9}
  ]
}
```
