# SOMNISENSE — Complete System Validation Campaign
## Step 2A: AI Service and Simulator Worker Validation Report

**Validation Date:** 2026-11-27  
**Repository:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`  
**Branch / Commit Baseline:** `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`  
**Scope:** Strictly Step 2A (`ai-service` pytest suite, `simulator-worker` pytest suite, Model C artifact/schema parity, and non-destructive read-only smoke verification). No backend, frontend, database, or live E2E suites were modified or executed in this step.  
**Final Verdict:** **STEP 2A PASS WITH WARNINGS** *(All 17/17 existing tests and both non-destructive smoke tests passed with exit code `0`; non-blocking operational warnings match Starlette `httpx2` test-client deprecation and the external location of `.venv`.)*

---

## 1. Executive Summary

| Scope | Verification Method | Result | Status |
|---|---|---|---|
| **AI Service Automated Suite** | `pytest tests -v` (`ai-service/`, 2 test files) | **7/7 passed** (`1.60s`, exit `0`) | **PASS** *(1 Starlette deprecation warning)* |
| **Simulator Worker Automated Suite** | `pytest tests -v` (`simulator-worker/`, 2 test files) | **10/10 passed** (`4.75s`, exit `0`) | **PASS** *(1 Starlette deprecation warning)* |
| **Model C Artifact SHA-256 Parity** | Pre- & post-execution `Get-FileHash` vs frozen digests | **5/5 exact matches** | **PASS** |
| **Model C Non-Destructive Smoke Test** | Direct `ModelCEngine` + `feature_schema.json` check | **16 predictors match**, `NORMAL`/`COMPLETED` (`0.119984`), reproducible, `DEGRADED` gated as `REJECTED` | **PASS** *(synthetic fixture only — not clinical validation)* |
| **Simulator 6-Preset Smoke Test** | `SimulationEngine` steps `1..34` across all 6 quality presets | All **6/6 presets** deterministic (`CLEAN`, `DEFAULT`, `NOISY`, `TRANSIENT_DROPOUT`, `DEGRADED`, `PROLONGED_DISCONNECT`) | **PASS** |

---

## 2. Environment and Interpreter Information

- **Target Interpreter:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe` (`Python 3.14.10`) — strictly unmodified; no packages installed or upgraded.
- **Bytecode & Cache Hygiene:** Executed with `PYTHONDONTWRITEBYTECODE=1`, `-B`, and `-o cache_dir=%TEMP%\...` followed by temp cache cleanup.
- **Verified Imports (`IMPORTS_OK`):** `fastapi`, `uvicorn`, `pydantic`, `joblib`, `scikit-learn`, `numpy`, `pandas`, `scipy`, `httpx`, `pytest`.
- **Pre-Existing Running Python/Uvicorn Processes:** None.

---

## 3. AI Service Test Results (`ai-service/tests`)

Executed in `ai-service/` (`exit 0`, **7 passed, 0 failed, 0 skipped, 1 warning** in `1.60s`):

| Test File & Case | Verified Behavior | Status |
|---|---|---|
| `test_artifact_and_parity.py::test_frozen_artifact_hashes_and_zero_fitting` | Verifies Model C & schema SHA-256 digests, runs `ModelCEngine.evaluate_window`, confirms `COMPLETED`/`NORMAL` (`< 0.50`) and bit-exact immutability of classifier `coef_`, `intercept_`, scaler `mean_`, and imputer `statistics_` | **PASS** |
| `test_artifact_and_parity.py::test_16_feature_schema_ordering_and_probability_parity` | Asserts `APPROVED_16_PREDICTORS` exact ordering and `< 1e-9` parity between `ModelCEngine` / `inference.py` `predict_observation` and direct `pipeline.predict_proba`, threshold `0.50` | **PASS** |
| `test_artifact_and_parity.py::test_1hz_timestamp_bucketing_duplicates_subsecond_and_sanitization` | Verifies 360-second causal grid alignment, sub-second bucketing tie-breaker, out-of-range sanitization (`spo2 < 50` -> `NaN`, `hr > 220` -> `NaN`), boundary exclusion (`window_end`), missing gaps -> `NaN` | **PASS** |
| `test_fastapi_sidecar.py::test_health_ready_and_auth_enforcement` | Verifies `/internal/ai/health` (`200`), `/internal/ai/ready` (`200 READY`, `503` when API key empty), and `401` when `X-Internal-AI-Key` missing or invalid | **PASS** |
| `test_fastapi_sidecar.py::test_evaluate_window_normal_and_apnea_valid_windows` | Verifies `X-Correlation-Id` echo, `VALID` normal baseline -> `COMPLETED`/`NORMAL` (`[0, 0.50)`), and smooth synthetic desaturation -> `NEEDS_REVIEW`/`APNEA_EVENT` (`[0.50, 1.0]`) | **PASS** |
| `test_fastapi_sidecar.py::test_degraded_and_rejected_windows_never_reach_predict_proba` | Uses spy on `predict_observation`: `DEGRADED` (`8s` gap -> `REJECTED`/`DEGRADED`, `SENSITIVITY_ONLY`) and `REJECTED` (`20s` gap -> `REJECTED`/`REJECTED`, `REJECT_GAP_DOMINATED`) never invoke model prediction (`spy.call_count == 0`) and return `null` class/confidence | **PASS** |
| `test_fastapi_sidecar.py::test_invalid_window_boundaries_return_400` | Invalid `[windowStart, windowEnd)` duration returns HTTP `400` with `code = INVALID_REQUEST` | **PASS** |

---

## 4. Model C Hash Verification

Verified identically before and after Step 2A execution against [ai-service/artifacts/model_c/](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/model_manifest.json):

| Artifact | Verified SHA-256 Digest | Expected Match |
|---|---|---|
| `feature_schema.json` | `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7` | **PASS** |
| `inference.py` | `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB` | **PASS** |
| `model_c_pipeline.joblib` | `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA` | **PASS** |
| `model_manifest.json` | `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418` | **PASS** |
| `model_metadata.json` | `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714` | **PASS** |

---

## 5. Feature Schema Validation

- Cross-checked `feature_schema.json` against `app.signal_processing.APPROVED_16_PREDICTORS`: exact 16-feature list length (`16`) and index order (`spo2_mean` through `hr_mean_absolute_diff`) match cleanly (`PASS`).

---

## 6. Model Loading and Inference Smoke-Test Results

Performed non-destructively in memory using `ModelCEngine` and documented 360-second synthetic test-fixture inputs (distinct from automated pytest runs):
- **Result (`PASS`, exit `0`):**
  - `ModelCEngine.ready == True` (`phase7_model_c:1.0.0`)
  - Valid baseline (`SpO2=97.0`, `HR=64.0`): `predictionStatus=COMPLETED`, `inputQualityStatus=VALID`, `predictedClass=NORMAL`, finite `confidenceScore=0.119984` (within `[0.0, 1.0]`).
  - Reproducibility: Repeated identical invocation returned identical class, status, quality, and `confidenceScore`.
  - Quality gating (`8s` gap): Returned `predictionStatus=REJECTED`, `inputQualityStatus=DEGRADED`, `predictedClass=None`, `confidenceScore=None`.
- *Scope note: Uses synthetic fixtures only; makes zero claims of clinical diagnostic accuracy.*

---

## 7. Authentication and Invalid-Input Results

- Validated via `test_health_ready_and_auth_enforcement` and `test_invalid_window_boundaries_return_400`: missing/wrong `X-Internal-AI-Key` -> `401`, unconfigured key -> `/ready` `503`, malformed window geometry -> `400 INVALID_REQUEST`, out-of-range vitals sanitized to `NaN`, degraded/gap windows blocked from model prediction -> **PASS**.

---

## 8. Simulator Worker Test Results (`simulator-worker/tests`)

Executed in `simulator-worker/` (`exit 0`, **10 passed, 0 failed, 0 skipped, 1 warning** in `4.75s`):

| Test File & Case | Verified Behavior | Status |
|---|---|---|
| `test_engine_s1_s3.py::test_seeded_determinism_and_step_resume_fast_forward` | Identical seed outputs across playback speeds `1.0x` vs `5.0x`; `fast_forward_before_step(15)` matches continuous sequence steps `15..24` bitwise | **PASS** |
| `test_engine_s1_s3.py::test_s2_scenarios_produce_distinct_physiological_dynamics` | Exercises all 4 S2 scenarios (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`), bounds `[40,100]` / `[20,250]`, `ScenarioLibrary.list_scenarios() >= 4` | **PASS** |
| `test_engine_s1_s3.py::test_s3_quality_presets_and_transient_dropouts` | `TRANSIENT_DROPOUT` null intervals, `NOISY` bounds, and custom motion artifact shifts | **PASS** |
| `test_engine_s1_s3.py::test_simulator_worker_contains_no_database_or_ai_model_dependencies` | Static scan confirms zero DB driver (`psycopg`, `asyncpg`, `sqlalchemy`, `pg8000`) or Model C (`joblib`, `sklearn`, `evaluate-window`) tokens across `app/**/*.py` and `requirements.txt` | **PASS** |
| `test_worker_lifecycle_and_fencing.py::test_health_ready_and_internal_key_auth` | `/internal/sim/health` (`databaseAccess: false`), `/ready` (`200`/`503`), `401` on invalid/missing `X-Internal-Sim-Key`, `X-Correlation-Id` echo | **PASS** |
| `test_worker_lifecycle_and_fencing.py::test_start_pause_resume_continuity_and_older_gen_protection` | Contiguous `1`-based `readingKey` sequence across `start -> pause -> resume`, `workerGeneration` increments `1 -> 2`, stale gen-1 `/pause` rejected cleanly | **PASS** |
| `test_worker_lifecycle_and_fencing.py::test_http_control_endpoints_drive_lifecycle_and_graceful_shutdown` | Full HTTP `/start`, `/pause`, `/resume`, `/stop` + lifespan `shutdown_all` (`active_count == 0`) | **PASS** |
| `test_worker_lifecycle_and_fencing.py::test_stale_generation_409_terminates_immediately_without_retries` | HTTP `409 STALE_WORKER_GENERATION` transitions immediately to `FENCED_STOPPED` with `len(calls) == 1` (zero retries) | **PASS** |
| `test_worker_lifecycle_and_fencing.py::test_network_retry_preserves_batch_order_and_backpressure_limits` | `ReadTimeout` -> `503` -> `200` preserves exact identical `readingKey` payload across retries | **PASS** |
| `test_worker_lifecycle_and_fencing.py::test_lease_expiration_halts_worker_when_backend_unreachable` | Unreachable backend past lease duration halts cleanly (`LEASE_EXPIRED` / `FAILED_BACKPRESSURE`, `lastSubmittedStep == 0`) | **PASS** |

---

## 9. Scenario-Specific Observations

- Verified across `normal_sleep` (stable SpO2 `> 95%`), `severe_osa` (`< 90%` desaturation nadir and higher post-arousal HR peak than `normal_sleep`), `moderate_hypopnea` (intermediate nadir shallower than `severe_osa`), and `cheyne_stokes_csa` (bounded oscillatory cycles) via automated tests (**PASS**).
- Verified all 6 `QualityDegradation` presets (`CLEAN`, `DEFAULT`, `NOISY`, `TRANSIENT_DROPOUT`, `DEGRADED`, `PROLONGED_DISCONNECT`) deterministically over steps `1..34` via additional smoke execution (**PASS**: emitted `0`, `0`, `0`, `8`, `19`, and `24` null dropout steps respectively, with bitwise reproducibility across repeated `seed=42` instantiations).

---

## 10. Determinism Results

- **Model C Inference:** Repeated evaluation of valid 360s fixture produced identical `COMPLETED` / `NORMAL` / `0.119984` output (**PASS**).
- **Simulator Engine:** Confirmed seed determinism (`1.0x == 5.0x`) and `fast_forward_before_step` bitwise resume parity in pytest, plus bitwise preset determinism across all 6 quality profiles in smoke check (**PASS**).

---

## 11. Worker Lifecycle and Fencing Results

- Verified HTTP & async `WorkerManager` handling for `/start`, `/pause`, `/resume`, `/stop`, `/status`, stale gen-1 `/pause` rejection, immediate `409` fencing termination without retries, backoff retry preserving exact `readingKey` batches, and lease-expiration halt (**PASS**).

---

## 12. Architecture Boundary Verification

- Static AST/token inspection confirmed zero database drivers and zero Model C/AI evaluation calls inside `simulator-worker` (**PASS**). All simulator batches target `POST /api/v1/ingestion/readings` via `BackendIngestionClient` (**PASS**).

---

## 13. Warnings and Failures

- **Failures:** `0` across all existing tests and smoke checks.
- **Warnings (`WARNING`):**
  1. Starlette `TestClient` emits `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` (1 warning per suite; environment dependency pinned in requirements).
  2. External `.venv` path (`C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv`) remains required because system `python.exe` installs lack FastAPI/pytest dependencies.
  3. Live multi-process HTTP/database integration (Step 2B/2D) and live `uvicorn` runtime execution remain **`NOT VERIFIED`** in Step 2A by design.

---

## 14. Evidence and Command Exit Codes

- `ai-service` pytest (`-B -o cache_dir=...`): Exit code **`0`** (`7 passed, 1 warning in 1.60s`).
- `simulator-worker` pytest (`-B -o cache_dir=...`): Exit code **`0`** (`10 passed, 1 warning in 4.75s`).
- Model C non-destructive smoke script (`-B`): Exit code **`0`** (`MODEL_C_SMOKE_OK features=16 class=NORMAL status=COMPLETED score=0.119984 reproducible=True rejected=REJECTED/DEGRADED`).
- Simulator 6-preset determinism smoke script (`-B`): Exit code **`0`** (`QUALITY_PRESETS_SMOKE_OK CLEAN(nulls=0), DEFAULT(nulls=0), NOISY(nulls=0), TRANSIENT_DROPOUT(nulls=8), DEGRADED(nulls=19), PROLONGED_DISCONNECT(nulls=24)`).

---

## 15. Final Readiness Verdict

**Verdict:** **`STEP 2A PASS WITH WARNINGS`**

Both standalone Python services passed all existing unit/contract tests (`7/7` AI service, `10/10` simulator worker), all 5 frozen Model C SHA-256 hashes matched verbatim before and after testing, and non-destructive smoke checks confirmed 16-predictor schema parity, `VALID`-only inference gating, and deterministic behavior across all 6 simulator quality presets. Ready to proceed to Step 2B upon user review.
