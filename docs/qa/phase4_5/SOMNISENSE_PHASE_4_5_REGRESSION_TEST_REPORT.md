# SOMNISENSE Phase 4.5 — Regression, Model C & SQE Verification Report

**Audit Date:** 2026-11-30  
**Gates Covered:** Gate B (Source Suites), Gate C (Model C & SQE Integrity), Gate D (Scenarios & Sensor Quality)  
**Verdict:** **PASS**

---

## 1. Source-Level Automated Test Suites (Workstream B)

All existing application test suites were freshly re-executed without altering application logic, Flyway migrations, dependencies, or frozen model artifacts:

| Test Suite | Command / Environment | Previous Baseline | Phase 4.5 Actual Result | Duration | Evidence |
|---|---|---|---|---|---|
| **Backend (Spring Boot 4.2.0 / Java 21)** | Isolated ephemeral host PG 19 (`127.0.0.1:63398`), `mvnw.cmd test -B` (`37` suites) | 222/222 | **222 / 222 passed** (`0` fail, `0` skip) | `65.999s` | [`backend_surefire_summary.json`](../evidence/phase4_5/backend_surefire_summary.json) |
| **AI Service (FastAPI / Python 3.14.10)** | Existing venv `pytest ai-service\tests -v` | 22/22 | **22 / 22 passed** (`0` fail, `0` skip) | `4.28s` | [`pytest_ai_service.txt`](../evidence/phase4_5/pytest_ai_service.txt) |
| **Simulator Worker (Python 3.14.10)** | Existing venv `pytest tests -v` in `simulator-worker` | 10/10 | **10 / 10 passed** (`0` fail, `0` skip) | `4.96s` | [`pytest_simulator_worker.txt`](../evidence/phase4_5/pytest_simulator_worker.txt) |
| **Phase 3D Pipelines (UCDDB + MESA prep)** | Existing venv `pytest scripts\qa\phase3d -v` | 10/10 | **10 / 10 passed** (`0` fail, `0` skip) | `2.45s` | [`pytest_phase3d.txt`](../evidence/phase4_5/pytest_phase3d.txt) |
| **Phase 3E Replay & Adapter** | Existing venv `pytest test_phase3e_adapter_and_replay.py -v` | 3/3 | **3 / 3 passed** (`0` fail, `0` skip) | `0.20s` | [`pytest_phase3e.txt`](../evidence/phase4_5/pytest_phase3e.txt) |
| **Frontend Vitest** | `npm run test` (`vitest run v5.1.2`, `5` test files) | 15/15 | **15 / 15 passed** (`0` fail, `0` skip) | `4.58s` | [`frontend_regression_summary.txt`](../evidence/phase4_5/frontend_regression_summary.txt) |
| **Frontend ESLint** | `npm run lint` (`eslint .`) | 0 errors | **0 errors** (exit `0`) | — | [`frontend_regression_summary.txt`](../evidence/phase4_5/frontend_regression_summary.txt) |
| **Frontend Production Build** | `npm run build` (`vite v8.3.8`, `2664` modules) | Successful | **Built cleanly** (exit `0`) | `1.02s` | [`frontend_regression_summary.txt`](../evidence/phase4_5/frontend_regression_summary.txt) |

**Backend Ephemeral DB Note:** An initial sandboxed attempt of `initdb.exe` stalled inside Windows Sandbox IPC; running cleanly outside sandbox initialized an isolated ephemeral PG19 cluster under `%TEMP%` on port `63398`, ran all `222` tests cleanly without touching Docker `somnisense_postgres_data` or host PostgreSQL services, and removed `%TEMP%` artifacts in `finally`.

---

## 2. Frozen Model C & SQE Integrity Verification (Workstream C)

Evidence saved in [`model_c_and_sqe_integrity.json`](../evidence/phase4_5/model_c_and_sqe_integrity.json):

| Frozen File (`artifacts/model_c/`) | Host SHA-256 = Container `somnisense-ai-service-1` SHA-256 | Match |
|---|---|---|
| `feature_schema.json` | `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7` | **true** |
| `inference.py` | `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb` | **true** |
| `model_c_pipeline.joblib` | `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca` | **true** |
| `model_manifest.json` | `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418` | **true** |
| `model_metadata.json` | `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714` | **true** |

- **Model Contract:** `phase7_model_c:1.0.0`, `decisionThreshold = 0.50`, `featureCount = 16`.
- **Sensor Quality Engine:** Active `phase3b_sqe:1.0.1`, legacy parity `phase3b_sqe:1.0.0` preserved.
- Deterministic parity, 1Hz causal bucketing, boundary-safe probability rounding (`0.499999` vs `0.500000`), and B1–B9 rules verified across AI `test_artifact_and_parity.py`, `test_phase3c_score_consistency.py`, and `test_sensor_quality_engine.py`.

---

## 3. Sensor Quality & Physiological Scenario Regression (Workstream D)

Executed directly across `SimulationEngine` (`somnisense-simulator-worker-1`) and `ModelCEngine` (`somnisense-ai-service-1`) over canonical `360s` (`[300s, 360s)` evaluation + `300s` baseline context) synthetic streams ([`workstream_d_scenario_sqe_matrix.json`](../evidence/phase4_5/workstream_d_scenario_sqe_matrix.json)):

### A. Supported Simulator Scenarios (`CLEAN` Quality Preset, `seed=42`)

| Scenario (`scenarioId`) | Sim SpO2 Range (%) | Sim HR Range (bpm) | Outcome / Status | Score | SQE Status & Gate |
|---|---:|---:|---|---:|---|
| `normal_sleep` | `97.26–97.75` | `61.54–66.51` | `NORMAL` (`COMPLETED`) | `0.247451` | `TRUSTWORTHY` / `VALID` |
| `severe_osa` | `84.36–96.70` | `58.58–84.34` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.961809` | `TRUSTWORTHY` / `VALID` |
| `cheyne_stokes_csa` | `88.91–95.25` | `66.08–80.30` | `APNEA_EVENT` (`NEEDS_REVIEW`) | `0.738541` | `TRUSTWORTHY` / `VALID` |
| `moderate_hypopnea` | `90.38–96.25` | `62.78–72.93` | `NORMAL` (`COMPLETED`) | `0.169596` | `TRUSTWORTHY` / `VALID` |

*Scientific honesty note: Synthetic scenarios verify waveform mechanics and integration; `moderate_hypopnea` (`50%` partial reduction) produces milder desaturations (`90.38%` floor) that fell below the `0.50` Model C window threshold in `[300s, 360s)` rather than acting as clinical diagnostic validation.*

### B. SQE Edge Cases & Gating Verification

| Edge Condition | `predictionStatus` | `overallStatus` / Gate | Observed Reason Codes |
|---|---|---|---|
| Missing SpO2 window (`[300,360)`) | `REJECTED` | `INSUFFICIENT_EVIDENCE` / `REJECTED` | `SPO2:REJECT_EMPTY`, `STALE_SENSOR_DATA` |
| Missing HR window (`[300,360)`) | `REJECTED` | `INSUFFICIENT_EVIDENCE` / `REJECTED` | `HR:REJECT_EMPTY`, `STALE_SENSOR_DATA` |
| Sensor disconnect (`45s` gap) | `REJECTED` | `INSUFFICIENT_EVIDENCE` / `REJECTED` | `SPO2:REJECT_GAP_DOMINATED_45S`, `HR:REJECT_GAP_DOMINATED_45S` |
| Joint flatline / freeze (`200s`) | `REJECTED` | `SENSOR_INTEGRITY_FAILURE` / `REJECTED` | `SPO2_FLATLINE_SUSPECTED`, `HR_FLATLINE_SUSPECTED`, `JOINT_SIGNAL_FREEZE`, `JOINT_EXTENDED_FREEZE` |
| Severe high-frequency noise | `REJECTED` | `SENSOR_INTEGRITY_FAILURE` / `REJECTED` | `EXCESSIVE_SIGNAL_NOISE` |
| Out-of-model range B9 (`SpO2=45.0`) | `REJECTED` | `SENSOR_INTEGRITY_FAILURE` / `REJECTED` | `SPO2:OUT_OF_MODEL_RANGE` |
| Physical storage invalid (`SpO2=35.0` all window) | `REJECTED` | `SENSOR_INTEGRITY_FAILURE` / `REJECTED` | `SPO2:REJECT_INVALID_VALUES` |
| Incomplete window (`20s` valid, `40s` missing) | `REJECTED` | `INSUFFICIENT_EVIDENCE` / `REJECTED` | `SPO2:REJECT_GAP_DOMINATED_40S`, `HR:REJECT_GAP_DOMINATED_40S` |
| Missing `[0,300)` context (`60s` window only) | `COMPLETED` | `TRUSTWORTHY` / `VALID` | Imputer baseline fallback (covered also by `AUD-005` test) |
| Late-arrival / backfill (`receivedAt +90s`) | `COMPLETED` | `TRUSTWORTHY` / `VALID` | Evaluated causally by `measuredAt` (paired with BE `Phase3aLateDataBackfillIntegrationTest`) |
