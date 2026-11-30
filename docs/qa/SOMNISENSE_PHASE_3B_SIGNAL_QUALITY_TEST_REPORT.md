# SOMNISENSE — Phase 3B Signal Quality Test Report

**Execution Date:** 2026-11-27  
**Environment:** Windows 11, Python `3.14.10`, Java 21 (`backend\mvnw.cmd test -B`), isolated `%TEMP%` PostgreSQL 19.0, Vitest `5.1.2`

---

## 1. Automated Suite Summary (`246 / 246` Passed)

| Suite | Total | Passed | Failed | Errors | Skipped | Duration | Result |
|---|---:|---:|---:|---:|---:|---:|---|
| Python `ai-service/tests` ([test_sensor_quality_engine.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/tests/test_sensor_quality_engine.py) + parity + FastAPI) | 16 | 16 | 0 | 0 | 0 | 2.89 s | **PASS** |
| Python `simulator-worker/tests` | 10 | 10 | 0 | 0 | 0 | 4.73 s | **PASS** |
| Spring Boot `backend` (`mvnw.cmd test -B`, PG 19.0) | 210 | 210 | 0 | 0 | 0 | 78 s | **PASS** |
| React `frontend` (`npm test -- --run`) | 10 | 10 | 0 | 0 | 0 | 1.41 s | **PASS** |
| **Grand Total** | **246** | **246** | **0** | **0** | **0** | **—** | **PASS** |

---

## 2. Historical B1–B8 Reproduction Results

Verified via FastAPI `/internal/ai/evaluate-window` with `predict_observation` spy (`spy.call_count` confirms `0` Model C calls for `B2`–`B7`):

| Case | Outcome Before Phase 3B | Phase 3B Outcome | `inputQualityStatus` | Reason Codes / Message |
|---|---|---|---|---|
| **B1 (`97 / 64` flat)** | `COMPLETED / NORMAL` | `COMPLETED / NORMAL` (`TRUSTWORTHY`) | `VALID` | Not rejected solely for constancy |
| **B2 (`88 / 72` flat)** | `COMPLETED / NORMAL (0.1299)` | `REJECTED` (no Model C call) | `REJECTED` | `SPO2_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE` |
| **B3 (`50 / 30` flat)** | `COMPLETED / NORMAL (0.00028)` | `REJECTED` (no Model C call) | `REJECTED` | `SPO2_FLATLINE_SUSPECTED;HR_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE` |
| **B4 (`SpO2` flat, `HR` var)** | `COMPLETED / NORMAL` | `REJECTED` (no Model C call) | `DEGRADED` | `SPO2_FLATLINE_SUSPECTED;PARTIAL_CHANNEL_FAILURE` |
| **B5 (`HR` flat, `SpO2` var)** | `NEEDS_REVIEW / APNEA_EVENT (0.7938)` | `REJECTED` (no Model C call) | `DEGRADED` | `HR_FLATLINE_SUSPECTED;PARTIAL_CHANNEL_FAILURE` |
| **B6 (heavy noise)** | `NEEDS_REVIEW / APNEA_EVENT (0.9992)` | `REJECTED` (no Model C call) | `REJECTED` | `EXCESSIVE_SIGNAL_NOISE` |
| **B7 (drift then stuck)** | `COMPLETED / NORMAL (0.4845)` | `REJECTED` (no Model C call) | `REJECTED` | `SENSOR_DRIFT_SUSPECTED` |
| **B8 (stuck -> recovery)** | `w0` `NORMAL`, `w1` `NORMAL` | `w0` `REJECTED`, `w1` `COMPLETED / NORMAL` | `REJECTED` -> `VALID` | Clean recovery without poisoning `w1` |

---

## 3. Additional Synthetic & Edge-Case Verification

- **S2 Physiological Scenarios (`SimulationEngine`):** `normal_sleep`, `severe_osa`, `moderate_hypopnea`, `cheyne_stokes_csa` all passed as `TRUSTWORTHY` / `VALID` and reached Model C cleanly.
- **Missing Channels:** SpO2-only missing -> `SPO2:REJECT_EMPTY`; HR-only missing -> `HR:REJECT_EMPTY`; both missing -> `SPO2:REJECT_EMPTY;HR:REJECT_EMPTY`.
- **Quantized Calm SpO2 & Gradual Physiological Change:** Passed as `VALID`.
- **Transient 1s SpO2 (`82%`) / HR (`145 BPM`) Spikes:** Gated as `DEGRADED` (`POSSIBLE_MOTION_ARTIFACT`).
- **Disconnect (`18s` gap) & Stale Context-Only Readings:** Gated as `REJECT_GAP_DOMINATED_18S` and `STALE_SENSOR_DATA`.
- **B9 Interaction (`SpO2=45%`):** Continues emitting `SPO2:OUT_OF_MODEL_RANGE` (`REJECTED`) without weakening Phase 3A domain rules.
- **C1–C5 Regressions:** All `ai-service` (`test_artifact_and_parity.py`, `test_fastapi_sidecar.py`) and `backend` (`Phase3a*`, `SensorDataContractAndIngestionTest`) tests remain 100% green.
- **Fail-Safe Exception Handling:** Simulated `RuntimeError` inside `assess_window_quality` returned `QUALITY_ENGINE_INTERNAL_ERROR` (`REJECTED`) with `0` Model C calls.
