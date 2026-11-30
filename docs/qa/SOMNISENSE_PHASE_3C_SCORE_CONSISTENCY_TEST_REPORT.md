# SOMNISENSE — Phase 3C Score Consistency & Regression Test Report

**Execution Date:** 2026-11-27  
**Database:** Isolated `%TEMP%` PostgreSQL 19.0 (`somnisense_test_db`)

---

## 1. Automated Suite Summary (`252 / 252` Passed + Lint + Builds)

| Check | Total | Passed | Failed | Errors | Skipped | Result |
|---|---:|---:|---:|---:|---:|---|
| Python `ai-service/tests` ([test_phase3c_score_consistency.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/tests/test_phase3c_score_consistency.py) + 3A + 3B) | 18 | 18 | 0 | 0 | 0 | **PASS** |
| Python `simulator-worker/tests` | 10 | 10 | 0 | 0 | 0 | **PASS** |
| Spring Boot `backend` (`mvnw.cmd test -B`, PG 19.0, Flyway `V1`–`V8`) | 212 | 212 | 0 | 0 | 0 | **PASS** |
| React `frontend` (`vitest run --run`) | 12 | 12 | 0 | 0 | 0 | **PASS** |
| React `eslint .` | — | — | 0 | 0 | — | **PASS** |
| React `vite build` (MOCK & `--mode production` LIVE) | 2 | 2 | 0 | 0 | — | **PASS** |
| Live Chromium Playwright E2E walkthrough | — | — | — | — | — | **NOT VERIFIED** *(not run in 3C)* |

---

## 2. Ten-Point Threshold Boundary Matrix (`0.50` Boundary)

Verified end-to-end across Python `serialize_boundary_safe_score`, FastAPI JSON, Java `BigDecimal` (`PredictionService`), PostgreSQL `numeric(7, 6)`, `PredictionResponse`, and React `formatConfidenceScore`:

| Raw Float64 Score | Unrounded Decision | Python / PG / API Score | React Display | Consistent? |
|---|---|---|---|---|
| `0.4999990` | `NORMAL` (`COMPLETED`) | `0.499999` | `49.9999%` | **Yes** (`< 50%`) |
| `0.4999994` | `NORMAL` (`COMPLETED`) | `0.499999` | `49.9999%` | **Yes** (`< 50%`) |
| `0.4999995` | `NORMAL` (`COMPLETED`) | `0.499999` | `49.9999%` | **Yes** (`< 50%`) |
| `0.4999996` | `NORMAL` (`COMPLETED`) | `0.499999` | `49.9999%` | **Yes** (`< 50%`) |
| `0.4999999` | `NORMAL` (`COMPLETED`) | `0.499999` | `49.9999%` | **Yes** (`< 50%`) |
| `0.5000000` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.500000` | `50.0%` | **Yes** (`>= 50%`) |
| `0.5000001` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.500000` | `50.0%` | **Yes** (`>= 50%`) |
| `0.5000004` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.500000` | `50.0%` | **Yes** (`>= 50%`) |
| `0.5000005` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.500001` | `50.0%` | **Yes** (`>= 50%`) |
| `0.5000010` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.500001` | `50.0%` | **Yes** (`>= 50%`) |

*(Legacy contradictory test stubs in `SlidingWindowSchedulerIntegrationTest` `0.91` and `InferenceJobServiceTest` `0.88` with `NORMAL` were corrected to `0.09` and `0.12`.)*
