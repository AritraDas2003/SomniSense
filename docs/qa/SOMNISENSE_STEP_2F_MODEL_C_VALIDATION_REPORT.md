# SOMNISENSE — Complete System Validation Campaign
## Step 2F: Comprehensive Model C Validation and Evaluation Report

- **Campaign Step:** Step 2F — Comprehensive Model C Validation and Evaluation
- **Execution Date:** 2026-11-27 (`2026-11-27T12:39:07Z` UTC)
- **Repository:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`
- **Branch:** `stage4/continuous-monitoring-simulator`
- **Baseline Commit (`HEAD`):** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Evaluation Target:** Frozen Phase 7 Model C (`phase7_model_c:1.0.0`, [model_c_pipeline.joblib](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/model_c_pipeline.joblib))
- **Final Verdict:** **STEP 2F TECHNICAL PASS — PREDICTIVE VALIDATION NOT VERIFIED**

> **Verdict Summary:** Frozen Model C passed all technical engineering, structural, cryptographic, preprocessing, reproducibility, threshold-contract, `VALID`-only quality-gating, HTTP API parity, runtime latency, and parameter-immutability checks with zero source or artifact modifications. However, **independent clinical/predictive generalization (`NOT VERIFIED — NO SUITABLE INDEPENDENT LABELLED VALIDATION SET AVAILABLE`) and calibrated clinical probabilities (`"Probability calibration has not been established."`) remain unestablished** because 100% of the 50-patient `Sleep_Apnea_Dataset` (`N = 96,659` Formulation C windows) was used to fit `model_c_pipeline.joblib`, no post-hoc calibration wrapper exists in the frozen pipeline, and no external held-out labelled PSG dataset is present in the repository.

---

## 1. Executive Summary & Acceptance Gates (`A`–`M`)

| Gate | Domain | Result | Key Observed Proof |
|---|---|---|---|
| **Gate A — Artifact Integrity** | 5 frozen Model C SHA-256 checksums | **PASS** | All `5/5` SHA-256 digests match before & after execution |
| **Gate B — Model Architecture** | Pipeline structure & metadata concordance | **PASS** | `SimpleImputer(median)` -> `StandardScaler` -> `LogisticRegression(C=1.0, lbfgs)`; `0.0` residual vs `model_metadata.json` |
| **Gate C — Feature Contract** | Approved 16-predictor schema & ordering | **PASS** | `16/16` exact match across `feature_schema.json`, `inference.py`, `signal_processing.py`, `model_metadata.json`; Model D excluded |
| **Gate D — Signal Processing** | 1 Hz causal grid, bounds, rolling baseline | **PASS** | Out-of-order invariance, last-write-wins, `[50,100]`/`[30,220]` sanitization, strict future non-leakage verified |
| **Gate E — Inference Reproducibility** | Identical valid inputs & repeated evaluation | **PASS** | `0.0` diff (`ModelCInference` vs `pipeline`), `<= 4.09e-7` API 6-decimal rounding; `120/120` bit-identical repeats x `4` fixtures |
| **Gate F — Quality Gate** | `VALID`-only gating (`DEGRADED` / `REJECTED`) | **PASS** | `14/14` gate boundary tests passed; spy verified `0` `predict_observation` calls on all degraded/rejected inputs |
| **Gate G — Probability & Threshold** | Class mapping, bounds `[0,1]`, `>= 0.50` rule | **PASS** | `classes_=[0,1]`; index `1`=`APNEA_EVENT`; `>= 0.50` boundary verified (`0.49999975 -> 0`, `0.50 -> 1`, `0.50000025 -> 1`) |
| **Gate H — Robustness** | Synthetic disturbance & edge-case behavior | **PASS** *(with technical observations)* | `20/20` disturbance scenarios handled without crash/NaN; documented noise sensitivity & absence of flatline detector |
| **Gate I — Calibration** | Calibration method & probability meaning | **NOT ESTABLISHED** | **Probability calibration has not been established.** Raw uncalibrated logit scores; historical OOF `ECE = 8.03%`, slope `0.8594` |
| **Gate J — Independent Predictive Performance** | External / unseen labelled-data evaluation | **NOT VERIFIED** | **NOT VERIFIED — NO SUITABLE INDEPENDENT LABELLED VALIDATION SET AVAILABLE** |
| **Gate K — API Parity** | Direct pipeline vs Engine vs FastAPI HTTP | **PASS** | Exact parity (`0.168992`, `0.693222`, `DEGRADED` null fields); `401` auth, `400 INVALID_REQUEST`, `X-Correlation-Id` verified |
| **Gate L — Performance** | Cold load, warm sequential & 4-thread HTTP | **PASS** | Direct warm mean `0.5573 ms` (`1794.5/s`); full 360s engine mean `12.87 ms`; HTTP round-trip mean `15.36 ms` (`p95=24.52 ms`) |
| **Gate M — Immutability** | SHA-256 & in-memory pipeline parameters | **PASS** | Zero change across all `5` file hashes, `coef_`, `intercept_`, `mean_`, `scale_`, `var_`, and `statistics_` |

- **Existing AI Service Unit/Contract Suite:** `ai-service/tests` executed cleanly via `pytest -v -B` -> **`7/7` passed (`1.78s`, exit `0`, 1 non-blocking Starlette deprecation warning)**.

---

## 2. Git Baseline Verification

- **Repository Path:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`
- **Verified Branch:** `stage4/continuous-monitoring-simulator`
- **Verified `HEAD`:** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Baseline Integrity:** Zero tracked file modifications (`git diff --stat` empty). Existing Step 1 and Steps 2A–2E QA reports in `docs/qa/` and screenshots in `docs/qa/evidence/step2e/` were preserved intact. Read-only prototype directory `C:\Users\LORD\Downloads\Minor_Project\SomniSense` remained completely unmodified. Zero Git staging, commits, or pushes were performed.

---

## 3. Environment Details

- **Python Interpreter:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe` (`Python 3.14.10`, AMD64 / Windows 11 `10.0.26100-SP0`; note frozen artifacts were originally trained on `Python 3.14.7` with identical library versions).
- **Verified Dependencies (`requirements.txt` exact match):**
  - `numpy==2.5.3`
  - `scipy==1.18.1`
  - `pandas==3.0.5`
  - `scikit-learn==1.9.1`
  - `joblib==1.6.0`
  - `fastapi==0.163.1`
  - `uvicorn==0.54.0`
  - `pydantic==2.14.3`
  - `httpx==0.28.1`
  - `pytest==9.1.1`
- **Execution Hygiene:** Executed with `PYTHONDONTWRITEBYTECODE=1` and `python -B`; pytest cache stored under `%TEMP%` and deleted after execution.

---

## 4. Frozen Artifact SHA-256 Verification

Verified under [ai-service/artifacts/model_c/](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/model_manifest.json) before and after all Step 2F testing:

| Artifact | Expected SHA-256 | Pre-Test SHA-256 | Post-Test SHA-256 | Match |
|---|---|---|---|---|
| `feature_schema.json` | `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7` | Exact match | Exact match | **PASS** |
| `inference.py` | `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB` | Exact match | Exact match | **PASS** |
| `model_c_pipeline.joblib` | `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA` | Exact match | Exact match | **PASS** |
| `model_manifest.json` | `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418` | Exact match | Exact match | **PASS** |
| `model_metadata.json` | `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714` | Exact match | Exact match | **PASS** |

*Note:* [config.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/config.py) enforces lowercase `EXPECTED_MODEL_SHA256` and `EXPECTED_SCHEMA_SHA256` inside `ModelCEngine.__init__()`, failing startup if either binary or schema file diverges.

---

## 5. Model Architecture and Metadata Verification

From [model_metadata.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/model_metadata.json) and live `model_c_pipeline.joblib` inspection:

- **Model ID / Version:** `phase7_model_c` / `1.0.0` (`MODEL_VERSION_CONTRACT = "phase7_model_c:1.0.0"`).
- **Created At:** `2026-11-17 15:34:57 UTC` (frozen Gate 7 artifact).
- **Model Type:** `LogisticRegressionPipeline` (`sklearn.pipeline.Pipeline`).
- **Training Cohort Recorded in Metadata:** `96,659` windows across `50` patients (`49,382` positives = `51.09%`, `47,277` negatives = `48.91%`; `60.0s` window, `10.0s` stride, `>= 10.0s` Formulation C apnea/hypopnea overlap during full-sleep `VALID` windows).
- **Operating Policy:** `decision_threshold = 0.50`, temporal availability rule `t_avail = w_end`.
- **`confidenceScore` Contract Semantics ([model_engine.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/model_engine.py#L152-L163)):** `confidenceScore` is the raw positive-class logistic regression score `round(float(pipeline.predict_proba(X)[0, 1]), 6)` evaluated strictly when `inputQualityStatus == "VALID"`. It is **not** a clinically calibrated risk probability.

---

## 6. Pipeline Structure Verification

Direct runtime inspection of `engine.inference.pipeline`:

| Pipeline Step | Estimator Class | Inspected Configuration | Parameter Dimensions | All Finite |
|---|---|---|---|---|
| `imputer` | `SimpleImputer` | `strategy="median"` | `statistics_` shape `(16,)` | Yes (`max diff vs metadata = 0.0`) |
| `scaler` | `StandardScaler` | `with_mean=True, with_std=True` | `mean_` `(16,)`, `scale_` `(16,)`, `var_` `(16,)` | Yes (`max diff vs metadata = 0.0`) |
| `classifier` | `LogisticRegression` | `C=1.0, solver="lbfgs", max_iter=1000, random_state=42, l1_ratio=0.0 (L2)` | `coef_` `(1, 16)`, `intercept_` `(1,)` (`0.287729`), `classes_=[0, 1]`, `n_iter_=[81]` | Yes (`max diff vs metadata = 0.0`) |

- `pipeline.n_features_in_ == 16`
- `hasattr(pipeline, "feature_names_in_") == False` (fitted on NumPy values in the Gate 7 script; strict column ordering is enforced externally by [inference.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/inference.py#L24-L41) and [signal_processing.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L14-L31)).
- `hasattr(pipeline, "predict_proba") == True`.

---

## 7. Sixteen-Feature Schema Verification (`feature_schema_audit.json`)

Cross-checked `16` features across [feature_schema.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/feature_schema.json), `inference.APPROVED_16_PREDICTORS`, `signal_processing.APPROVED_16_PREDICTORS`, and `model_metadata.json` coefficient/scaler/imputer keys. All `4` sources matched 100% (`exact_16_match_all_sources == True`).

| # | Predictor Name | Type | Unit | Nullable in Schema | Schema Mean ± SD (Cohort Range) | Standardized `coef_[0]` | Application Match & Aligned |
|---:|---|---|---|---|---|---:|---|
| 1 | `spo2_mean` | `float64` | `%` | `false` | `92.632 ± 3.418` `[65.033, 99.300]` | `+1.653318` | Exact match |
| 2 | `spo2_min` | `float64` | `%` | `false` | `89.854 ± 6.326` `[53.000, 98.000]` | `-4.893491` | Exact match |
| 3 | `spo2_max` | `float64` | `%` | `false` | `95.129 ± 1.760` `[79.000, 100.000]` | `+0.856057` | Exact match |
| 4 | `spo2_std` | `float64` | `%` | `false` | `1.696 ± 2.093` `[0.000, 18.495]` | `-1.850601` | Exact match |
| 5 | `spo2_rolling_baseline` | `float64` | `%` | `true` (`176` nulls) | `95.044 ± 1.565` `[85.000, 100.000]` | `+0.130451` | Exact match |
| 6 | `spo2_max_desaturation_depth` | `float64` | `%` | `true` (`176` nulls) | `5.198 ± 6.142` `[0.000, 40.000]` | `-0.569018` | Exact match |
| 7 | `spo2_time_below_90` | `float64` | `seconds` | `false` | `8.304 ± 14.810` `[0.000, 60.000]` | `+0.205290` | Exact match |
| 8 | `spo2_time_below_95` | `float64` | `seconds` | `false` | `37.042 ± 23.256` `[0.000, 60.000]` | `+0.659098` | Exact match |
| 9 | `hr_mean` | `float64` | `BPM` | `false` | `64.165 ± 9.374` `[38.167, 107.300]` | `-1.609332` | Exact match |
| 10 | `hr_min` | `float64` | `BPM` | `false` | `57.879 ± 9.184` `[30.000, 97.000]` | `+0.646454` | Exact match |
| 11 | `hr_max` | `float64` | `BPM` | `false` | `71.898 ± 11.645` `[40.000, 123.000]` | `+0.848995` | Exact match |
| 12 | `hr_std` | `float64` | `BPM` | `false` | `3.655 ± 2.663` `[0.225, 23.267]` | `-0.055091` | Exact match |
| 13 | `hr_range` | `float64` | `BPM` | `false` | `14.019 ± 9.835` `[1.000, 73.000]` | `+0.401582` | Exact match |
| 14 | `hr_slope` | `float64` | `BPM/second` | `false` | `0.0004 ± 0.111` `[-1.088, 0.905]` | `+0.066219` | Exact match |
| 15 | `hr_sampled_rmssd` | `float64` | `BPM` | `false` | `1.697 ± 1.460` `[0.130, 20.167]` | `-0.077613` | Exact match |
| 16 | `hr_mean_absolute_diff` | `float64` | `BPM` | `false` | `0.875 ± 0.628` `[0.017, 11.797]` | `+0.166139` | Exact match |

- **Schema Input Validation Checks:** Missing required key -> `InputValidationError`; extra Model D feature (`cross_correlation_hr_spo2_lag0`) -> rejected; boolean -> rejected; `+/-inf` -> rejected; scrambled dict key order -> deterministically reordered to exact array indices `0..15` (`100%` aligned).

---

## 8. Signal-Processing Validation ([signal_processing.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py))

Verified properties against the implementation:

- **Temporal Architecture:** `CAUSAL_CONTEXT_SECONDS = 360` (`[context_start, window_end)`), `BASELINE_BUFFER_SECONDS = 300` (buckets `0..299`), `WINDOW_DURATION_SECONDS = 60` (buckets `300..359`), `1 Hz` causal grid.
- **Timestamp & Ordering Checks:**
  - Out-of-order / reversed readings produced bitwise-identical `360`-element SpO₂ and HR arrays (`shuffled_order_bitwise_equal = True`).
  - Sub-second duplicate bucketing (`+0.150s` vs `+0.850s`) and equal-`measured_at` `received_at` tie-breaking cleanly resolved via deterministic last-write-wins (`(measured_at ASC, received_at ASC, id ASC, input_index ASC)`).
  - Exact half-open inclusion `[context_start, window_end)`: `offset=0.0s` and `359.999s` included; `-0.001s` and `360.000s` excluded. Missing buckets stay `np.nan` (`never 0 or interpolated`).
  - **Bucket overwrite nuance observed:** When a later duplicate reading in the same 1s bucket has `spo2=None, heart_rate=66.0`, row-level last-write-wins overwrites `spo2_arr[10]` with `np.nan` alongside `hr_arr[10]=66.0`.
- **Sanitization Boundaries (`validate_spo2_reading` / `validate_hr_reading`):**
  - `SpO2 [50.0, 100.0]`: `49.9 -> None`, `50.0 -> 50.0`, `100.0 -> 100.0`, `100.1 -> None`, `None / "-" / True / inf -> None`.
  - `HR [30.0, 220.0]`: `29.9 -> None`, `30.0 -> 30.0`, `220.0 -> 220.0`, `220.1 -> None`, `None / "" / False / nan -> None`.
  - *(Note: Spring Boot `IngestionService` permits `[40, 100]` and `[20, 250]`, whereas the AI sidecar sanitizes `[50, 100]` and `[30, 220]` prior to quality gating for training parity.)*
- **Causality & Cold-Baseline Behavior:**
  - Adding severe apnea readings (`spo2=50.0, hr=200.0`) over `[window_end, window_end + 30s)` produced zero difference in output (`confidenceScore` & `predictedClass` unchanged).
  - `StreamingRollingBaseline` (300s 90th-percentile buffer, `min_valid_samples=240`, `outage_gap_threshold=5`, `warmup_streak_required=60`) is strictly causal (`prefix_out_a == prefix_out_b`).
  - When `[0, 300)` prior context is missing (e.g., first 60s of a new session), `baseline_360[300:]` remains all `NaN` (`60 < 240`), quality still passes as `VALID`, and `SimpleImputer` fills `spo2_rolling_baseline = 95.0` and `spo2_max_desaturation_depth = 3.0`, yielding `COMPLETED / NORMAL (0.112236)`.

---

## 9. Model Loading Verification

- Verified `ModelCEngine(cfg)` initialization checks: existence of `model_c_pipeline.joblib`, `feature_schema.json`, `inference.py`; SHA-256 verification against `EXPECTED_MODEL_SHA256` and `EXPECTED_SCHEMA_SHA256`; `APPROVED_16_PREDICTORS` equality check against frozen `inference.py`; deterministic warmup call (`self.ready = True`).
- Cold `ModelCEngine` construction + warmup completed in **`3.92 ms`**; isolated Uvicorn process startup to `GET /internal/ai/ready` (`200 READY`) completed in **`2168.7 ms`**.

---

## 10 & 11. Direct Pipeline Parity & Reproducibility Results

Evaluated `4` distinct 360-second valid fixtures across `direct pipeline.predict_proba(X)`, `ModelCInference.predict_observation(features)`, and `ModelCEngine.evaluate_window(...)`, plus `120` repeated sequential evaluations per fixture:

| Valid Fixture | Direct `pipeline` Prob | `ModelCInference` Helper Prob | `ModelCEngine` `confidenceScore` | `|Helper - Direct|` | `|Engine - Direct|` | Status / Class | `120` Repeats Identical |
|---|---:|---:|---:|---:|---:|---|---|
| `normal_baseline` | `0.1689915910088227` | `0.1689915910088227` | `0.168992` | `0.0` (`< 1e-9`) | `4.09e-7` *(6-dec rounding)* | `COMPLETED` / `NORMAL` | `True` (`120/120`) |
| `desaturation_heavy` | `0.6932220420264052` | `0.6932220420264052` | `0.693222` | `0.0` (`< 1e-9`) | `4.20e-8` *(6-dec rounding)* | `NEEDS_REVIEW` / `APNEA_EVENT` | `True` (`120/120`) |
| `irregular_hr` | `0.8492079222911393` | `0.8492079222911393` | `0.849208` | `0.0` (`< 1e-9`) | `7.77e-8` *(6-dec rounding)* | `NEEDS_REVIEW` / `APNEA_EVENT` | `True` (`120/120`) |
| `mixed_valid` *(3 NaNs)* | `0.3617298641704462` | `0.3617298641704462` | `0.361730` | `0.0` (`< 1e-9`) | `1.36e-7` *(6-dec rounding)* | `COMPLETED` / `NORMAL` | `True` (`120/120`) |

- Zero variance observed across class, status, input quality, or score over all `480` repeated runs (`4 x 120`).

---

## 12. Threshold and Classification Behaviour

- **Verified Operating Rule ([inference.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/inference.py#L223-L225)):**
  - `positive_prob = float(probs[0, 1])` (negative class `0`, positive class `1` verified via `classes_ = [0, 1]`)
  - `binary_pred = int(positive_prob >= 0.50)` (`1 -> APNEA_EVENT / NEEDS_REVIEW`, `0 -> NORMAL / COMPLETED`).
- **Deterministic Boundary-Logit Verification** *(solving standardized `w^T z + b` along `spo2_min` around target logits)*:

| Test Point | Target Logit | Adjusted `spo2_min` | Observed `probability` | `prediction` | In `[0,1]` & Finite |
|---|---:|---:|---:|---:|---|
| `below_low` | `-2.0` | `94.627989` | `0.1192029220` | `0` | `True` |
| `just_below_threshold` | `-1e-6` | `92.042345` | `0.4999997500` | `0` | `True` |
| `exact_zero_logit` | `0.0` | `92.042344` | `0.5000000000000002` | `1` | `True` |
| `just_above_threshold` | `+1e-6` | `92.042342` | `0.5000002500` | `1` | `True` |
| `above_high` | `+2.0` | `89.456698` | `0.8807970780` | `1` | `True` |

- **Mocked Exact Equality Check:** `probs[0,1] = 0.50 -> prediction = 1`; `probs[0,1] = 0.499999 -> prediction = 0`.
- **Rounding-Order Contract Nuance:** In `ModelCEngine.evaluate_window`, `binary_pred` is evaluated in `ModelCInference` on unrounded `float64` **before** `round(..., 6)`. With mocked `prob = 0.4999996`, `ModelCEngine` returned `confidenceScore = 0.5` alongside `predictedClass = "NORMAL"` and `predictionStatus = "COMPLETED"`.
- **Natural Signal Desaturation Sweep (`[0.0%, 14.0%]` drop):** Smoothly crossed threshold `0.50` between `5.0%` (`0.429763`, `NORMAL`) and `7.0%` (`0.564186`, `APNEA_EVENT`), rising monotonically to `0.793596` at `14.0%`.

---

## 13. VALID / DEGRADED / REJECTED Input Quality Gating ([quality_gate_results.csv](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/quality_gate_results.csv))

Using `unittest.mock.patch.object(engine.inference, "predict_observation", wraps=...)`, all **`14/14`** quality-ladder boundary cases passed:

- **All `3` `VALID` cases** (`valid_full_360`, exact lower coverage boundary `48/60 = 80.0%`, and `cold_rolling_baseline_imputed`) invoked inference once (`actual_inference_calls == 1`) and populated non-null `predictedClass` & `confidenceScore`.
- **All `11` non-`VALID` cases (`DEGRADED` and `REJECTED`)** — spanning `47/60 = 78%` coverage, `6s` gap, `15s` gap, `30/60 = 50%` coverage, asymmetric `HR` `8s` gap, `16s` gap-dominated boundary, `20s` gap, `29/60 = 48%` insufficient coverage, `0/60` empty window, all-out-of-range (`spo2=45, hr=240`) sanitized to empty, and asymmetric empty `HR` — invoked `predict_observation` **`0` times** (`0` calls total), returned `predictionStatus = "REJECTED"`, preserved `inputQualityStatus` (`DEGRADED` or `REJECTED`), returned `predictedClass = null` & `confidenceScore = null`, and reported the exact combined rejection reason.

---

## 14. Robustness & Disturbance Testing (`20` Synthetic Scenarios)

| Scenario | Quality Status | Completeness | Inference Invoked | Prediction Status | Class | `confidenceScore` | Rejection Reason / Technical Observation |
|---|---|---|---|---|---|---|---|
| `sim_normal_sleep_CLEAN` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.247451` | Clean S2 baseline |
| `sim_normal_sleep_DEFAULT` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.247451` | Identical CLEAN base preset in S3 engine |
| `sim_severe_osa_CLEAN` | `VALID` | `16/16` | Yes | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.961809` | Severe desaturation & arousal cycle |
| `sim_moderate_hypopnea_NOISY` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.222578` | `[300,360)` spans quiescent segment of `120s` cycle |
| `sim_cheyne_stokes_csa_CLEAN` | `VALID` | `16/16` | Yes | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.738541` | Periodic CSA cycle |
| `sim_normal_sleep_TRANSIENT_DROPOUT_win1` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.265747` | Early disconnects `[20,28)`/`[85,93)` exited before `[300,360)` |
| `sim_normal_sleep_DEGRADED` | `DEGRADED` | `12/16` | **No** | `REJECTED` | `null` | `null` | `SPO2:SENSITIVITY_ONLY_COVERAGE_55PCT;HR:...` |
| `sim_normal_sleep_PROLONGED_DISCONNECT_early` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.247435` | Early `[10,45)` outage recovered cleanly over `[45,360)` |
| `gaussian_and_pink_stress` *(on normal_sleep)* | `VALID` | `16/16` | Yes | `NEEDS_REVIEW` | `APNEA_EVENT` | `0.681552` | **False-positive shift under heavy continuous noise** |
| `custom_transient_gap_inside_win` *(10s gap)* | `DEGRADED` | `16/16` | **No** | `REJECTED` | `null` | `null` | `SPO2:SENSITIVITY_ONLY_GAP_10S;HR:...` |
| `custom_extended_disconnect_inside_win` *(25s gap)* | `REJECTED` | `16/16` | **No** | `REJECTED` | `null` | `null` | `SPO2:REJECT_GAP_DOMINATED_25S;HR:...` |
| `isolated_out_of_range_outliers_2samples` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.119984` | Outliers (`150/260`, `35/15`) sanitized to `NaN` (`58/60` remain `VALID`) |
| `irregular_subsecond_2hz_sampling` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.102880` | `720` samples deterministically bucketed to `360` 1 Hz slots |
| `irregular_0_5hz_sampling` | `DEGRADED` | `12/16` | **No** | `REJECTED` | `null` | `null` | `SENSITIVITY_ONLY_COVERAGE_50PCT` blocked cleanly |
| `partial_channel_missing_hr` | `REJECTED` | `8/16` | **No** | `REJECTED` | `null` | `null` | `HR:REJECT_EMPTY` blocked cleanly |
| `partial_channel_missing_spo2` | `REJECTED` | `8/16` | **No** | `REJECTED` | `null` | `null` | `SPO2:REJECT_EMPTY` blocked cleanly |
| `edge_validity_lower_bounds_spo2_50_hr_30` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.000006` | **OOD linear extrapolation on constant extreme flatline** |
| `edge_validity_upper_bounds_spo2_100_hr_220` | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.003757` | Upper valid sanitization boundary accepted without error |
| `constant_flatline_normal` *(97 / 64)* | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.119984` | No flatline/stuck-sensor quality rejection rule |
| `constant_flatline_low_spo2` *(88 / 72)* | `VALID` | `16/16` | Yes | `COMPLETED` | `NORMAL` | `0.099070` | **Zero-variance constant low SpO₂ scored `NORMAL`** |

**Key Robustness Takeaways:** Missingness, partial channels, sub-second jitter, `0.5 Hz` under-sampling, and out-of-range spikes are handled safely. However, three structural model/gating behaviors require ongoing documentation: (1) sustained high-amplitude Gaussian/1/f noise can push `normal_sleep` above `0.50` (`0.681552`); (2) zero-variance stuck-sensor flatlines are not filtered by `evaluate_channel_quality`; and (3) sustained flatlines with `spo2_std=0`, `hr_std=0` (and `spo2_mean=50` / `88`) extrapolate to low logistic probability (`0.000006` / `0.099070`) due to opposing linear feature weights (`spo2_mean = +1.653`, `spo2_min = -4.893`, `hr_mean = -1.609`) outside the dynamic desaturation distribution seen in training.

---

## 15. Calibration Analysis

1. **Production Pipeline Structure:** `model_c_pipeline.joblib` contains `SimpleImputer -> StandardScaler -> LogisticRegression` with **no** calibration stage (no `CalibratedClassifierCV`, Platt scaling, or isotonic regression).
2. **Prevalence & Operating Policy:** Fitted on `N = 96,659` Formulation C full-sleep `VALID` windows with **`51.09%`** positive window prevalence (`49,382 / 96,659`) and fixed threshold `0.50`.
3. **Read-Only Audit of Historical Internal 5-Fold OOF Calibration (`..\SomniSense`, development provenance only — NOT independent held-out validation):**
   - Recomputing on the `96,659` historical OOF rows confirmed: **Calibration Slope = `0.859357`**, **Calibration Intercept = `-0.034045`**, **Brier Score = `0.160477`**, **Log Loss = `0.523337`**, and **10-bin Uniform ECE = `0.080328` (`8.03%`)**.
   - Decile deviations are strongly non-uniform: overprediction in bins `0.1–0.3` (`-0.0632`, `-0.0648`), severe underprediction across the decision transition zone bins `0.4–0.8` (`+0.0700`, `+0.1688`, `+0.1848`, `+0.1248`), and overconfidence saturation in bin `0.9–1.0` (`mean pred = 0.9637` vs `observed = 0.8504`, `-0.1132`).

> **Explicit Calibration Statement:** **Probability calibration has not been established.** `confidenceScore` must be presented solely as an uncalibrated statistical discrimination score from an educational logistic regression model, never as a clinical probability of disease.

---

## 16. Independent Labelled-Data Inventory

| Location | Inventory Finding | Training / Split Overlap | Eligible as Independent Test Set? |
|---|---|---|---|
| `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` | `0` datasets (`[]`); contains only frozen Model C artifacts, code, and tests | N/A | **No** |
| `C:\Users\LORD\Downloads\Minor_Project\SomniSense\Sleep_Apnea_Dataset` *(read-only sibling prototype)* | `50` adult PSG recordings (`01`..`50`: `_SpO2.csv`, `_HR.csv`, `_sleep_stage.csv`, `_annotation.json`); extracted to `163,540` 60s/10s windows (`96,659` Formulation C `VALID` sleep windows) | **100% of all `50/50` patients (`96,659/96,659` windows)** were used to fit frozen `model_c_pipeline.joblib` in `fit_final_model_c.py` | **No** *(100% patient overlap with final training cohort; running `model_c_pipeline.joblib` on it is in-sample resubstitution)* |
| External Benchmarks *(Apnea-ECG, SHHS, MESA, etc.)* | None present locally or in repository | N/A | **No** |

---

## 17. Predictive Metrics Disposition

Because **100%** of the available labelled real-patient PSG cohort (`50` patients, `96,659` Formulation C windows) was consumed to train `model_c_pipeline.joblib`, and zero external unseen PSG recordings exist:

> **Independent Predictive Performance Disposition:** **`NOT VERIFIED — NO SUITABLE INDEPENDENT LABELLED VALIDATION SET AVAILABLE.`**

*(For completeness of historical development provenance only — NOT as independent generalization of the frozen artifact — read-only recomputation confirmed the archived Gate 5 5-fold patient-disjoint CV OOF predictions: `AUROC = 0.850019`, `AUPRC = 0.817601`, `Sensitivity = 0.728342`, `Specificity = 0.847304`, `Precision = 0.832839`, `F1 = 0.777094`, `Balanced Accuracy = 0.787823`, `Accuracy = 0.786528`; vs. in-sample full-cohort resubstitution of `model_c_pipeline.joblib`: `AUROC = 0.862096`, `AUPRC = 0.838145`, `Accuracy = 0.793894`, reflecting `+0.012077` AUROC optimism. Offline historical OOF threshold sweep showed balanced accuracy `0.7399` at `0.30`, `0.7890` at `0.40`, `0.7878` at `0.50`, `0.7581` at `0.60`, `0.7184` at `0.70` — production threshold remains unchanged at `0.50`.)*

---

## 18. Inference Latency and Throughput Benchmarks ([latency_benchmark.csv](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/latency_benchmark.csv))

Measured separately across startup, model-only execution, full 360s signal+model evaluation, and live HTTP loopback requests (`127.0.0.1`):

| Benchmark Tier | Count | Min (ms) | Mean (ms) | Median (ms) | P90 (ms) | P95 (ms) | P99 (ms) | Max (ms) | Std (ms) | Throughput |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Cold `ModelCEngine` Init + Warmup | `1` | `3.9200` | `3.9200` | `3.9200` | `3.9200` | `3.9200` | `3.9200` | `3.9200` | `0.0000` | — |
| Live Uvicorn Startup -> `/ready` | `1` | `2168.70` | `2168.70` | `2168.70` | `2168.70` | `2168.70` | `2168.70` | `2168.70` | `0.00` | — |
| First Direct Inference (`ModelCInference`) | `1` | `0.7690` | `0.7690` | `0.7690` | `0.7690` | `0.7690` | `0.7690` | `0.7690` | `0.0000` | — |
| Direct Model-Only Warm Sequential (`predict_observation`) | `500` | `0.2395` | `0.5573` | `0.6263` | `0.7893` | `0.9401` | `1.3409` | `1.4512` | `0.2256` | **`1794.5 eval/s`** |
| Full `ModelCEngine` Sequential (`360s` grid + baseline + gate + ML) | `200` | `7.6083` | `12.8664` | `12.5041` | `17.5277` | `18.0950` | `21.2499` | `23.9722` | `3.4324` | **`77.7 eval/s`** |
| Live HTTP Sequential Round-Trip (`/evaluate-window`, `360` readings) | `150` | `9.0025` | `15.3616` | `13.0176` | `22.5453` | `24.5245` | `28.1490` | `78.8967` | `7.3159` | **`65.0 req/s`** |
| Live HTTP Server-Reported `processingTimeMs` | `150` | `7.0` | `10.9267` | `9.0` | `17.0` | `19.0` | `21.51` | `23.0` | `4.4633` | — |
| Controlled Concurrency (`4` Workers x `10` HTTP Calls) | `40` | `22.4458` | `51.3343` | `49.4099` | `76.9156` | `84.0362` | `88.2973` | `89.4222` | `17.7724` | **`62.3 req/s`** *(wall `641.9 ms`)* |

- *Architectural Latency Insight:* Pure model math requires **`~0.56 ms`** (`< 1.5 ms` max). End-to-end window evaluation with a full 360-second context takes **`~9–15 ms`** (`p99 = 28.15 ms` over HTTP) primarily due to `StreamingRollingBaseline.update` executing `np.percentile` on each post-warmup second (`~120` calls when all 360 buckets are present vs. `~0–3 ms` observed in early-session <240-sample windows during Step 2E). Across 4 concurrent callers, `40/40` returned `HTTP 200` with 100% deterministic output parity, well within the Stage 4 backend's `2 s` connect / `5 s` read timeout budget and `10 s` stride cadence.

---

## 19. Live FastAPI Sidecar Auth & 4-Way Parity Verification

Tested against an isolated loopback Uvicorn instance (`http://127.0.0.1:59384`) with ephemeral 50-char `AI_SERVICE_API_KEY`:

- **`GET /internal/ai/health`:** `200 OK` (`{"status": "UP", "service": "somnisense-ai"}`).
- **`GET /internal/ai/ready`:** `200 OK` (`status="READY"`, `modelVersion="phase7_model_c:1.0.0"`, verified `modelSha256`, `schemaSha256`, `authConfigured=true`).
- **Auth & Error Enforcement:**
  - Missing `X-Internal-AI-Key`: `401 Unauthorized`
  - Wrong `X-Internal-AI-Key` (with `X-Correlation-Id`): `401 Unauthorized` + `X-Correlation-Id` echoed
  - Window duration `!= 60s`: `400 Bad Request` (`code="INVALID_REQUEST"`)
  - Timezone-naive timestamp: `400 Bad Request` (`code="INVALID_REQUEST"`)
- **4-Way Output Parity (`Direct Pipeline` == `ModelCInference` == `ModelCEngine` == `Live HTTP POST /internal/ai/evaluate-window`):**
  - `normal_valid`: Direct `0.1689915910088227` | Helper `0.1689915910088227` | Engine `0.168992` (`NORMAL`/`COMPLETED`) | HTTP `0.168992` (`NORMAL`/`COMPLETED`) — **Exact parity**
  - `apnea_valid`: Direct `0.6932220420264052` | Helper `0.6932220420264052` | Engine `0.693222` (`APNEA_EVENT`/`NEEDS_REVIEW`) | HTTP `0.693222` (`APNEA_EVENT`/`NEEDS_REVIEW`) — **Exact parity**
  - `http-deg` (`8s` gap): HTTP returned `predictionStatus="REJECTED"`, `inputQualityStatus="DEGRADED"`, `predictedClass=null`, `confidenceScore=null`, `errorMessage="SPO2:SENSITIVITY_ONLY_GAP_8S;HR:SENSITIVITY_ONLY_GAP_8S"`, `X-Correlation-Id` echoed cleanly.

---

## 20. Model Parameter & Artifact Immutability

Captured before initialization and re-checked after Phases 1–13 completed:

- All `5` SHA-256 checksums: **100% identical** (`hashes_unchanged = True` across all 5 files).
- In-memory pipeline arrays via `np.array_equal`:
  - `imputer.statistics_`: **Unchanged (`True`)**
  - `scaler.mean_`, `scaler.scale_`, `scaler.var_`: **Unchanged (`True`)**
  - `classifier.coef_`, `classifier.intercept_`, `classifier.classes_`, `classifier.n_iter_`: **Unchanged (`True`)**

---

## 21. Step 2E Output Cross-Check

Comparing Step 2E live outputs against offline S1–S3 `SimulationEngine` (`seed=42`, Wave 1 offsets `0, 10, 20, 30, 40s`) fed through `ModelCEngine`:

| Step 2E Case | Step 2E Observed Contract | `seed=42` Contract Replay (`5` Windows `[0,60)..[40,100)`) | Assessment |
|---|---|---|---|
| `E2E-NORMAL-001` (`normal_sleep / DEFAULT`) | `COMPLETED` / `NORMAL` / `VALID` / `0.1705–0.1788` | `COMPLETED` / `NORMAL` / `VALID` / `0.170543–0.178792` | **Contract & band match** |
| `E2E-SEVERE-002` (`severe_osa / DEFAULT`) | `NEEDS_REVIEW` / `APNEA_EVENT` / `VALID` / `0.9554–0.9868` | `NEEDS_REVIEW` / `APNEA_EVENT` / `VALID` / `0.955371–0.986800` | **Contract & band match** |
| `E2E-HYPOPNEA-003` (`moderate_hypopnea / NOISY`) | `NEEDS_REVIEW` / `APNEA_EVENT` / `VALID` / `0.6885–0.7605` | `NEEDS_REVIEW` / `APNEA_EVENT` / `VALID` / `0.687120–0.790396` | **Contract matches** *(different stochastic seed/timing)* |
| `E2E-CS-004` (`cheyne_stokes_csa / CLEAN`) | `NEEDS_REVIEW` / `APNEA_EVENT` / `VALID` / `0.7809–0.8072` | `NEEDS_REVIEW` / `APNEA_EVENT` / `VALID` / `0.726498–0.758349` | **Contract matches** *(Step 2E started asynchronously)* |
| `E2E-DEGRADED-005` (`normal_sleep / DEGRADED`) | `REJECTED` / `null` / `DEGRADED` | `5/5` `REJECTED` / `null` / `DEGRADED` | **Contract matches** |
| `E2E-TDROP-007` (`TRANSIENT_DROPOUT`) | Windows 1–3,5 `REJECTED`/`DEGRADED`, Win 4 `COMPLETED` (`0.1830`) | Windows 1–3,5 `REJECTED`/`DEGRADED`, Win 4 `COMPLETED` (`0.173871`) | **Contract & window pattern match** |
| `E2E-PDISC-008` (`PROLONGED_DISCONNECT`) | Windows 1–3 `REJECTED`, Win 4 `DEGRADED`, Win 5 `COMPLETED` (`0.1767`) | Windows 1–3 `REJECTED`, Win 4 `DEGRADED`, Win 5 `COMPLETED` (`0.176435`) | **Contract & window pattern match** |

*Provenance Note:* Exact per-second raw database readings and random simulator seeds from Step 2E were torn down with the temporary cluster; therefore, this cross-check verifies contract compliance (`modelVersion`, `decisionThreshold`, class/status/quality semantics), not bitwise reproduction of Step 2E DB rows.

---

## 22. Failures, Warnings, and Technical Observations

- **Validation Failures:** **`0`** across `ai-service/tests` (`7/7`) and all deterministic Gate A–H, K–M checks.
- **Operational Warnings:**
  1. `StarletteDeprecationWarning` (`Using httpx with starlette.testclient is deprecated; install httpx2 instead`) emitted once during `pytest ai-service/tests`.
  2. External `.venv` path (`..\SomniSense\.venv`) remains required for Python execution.
- **Technical Model & Preprocessing Observations (Documented Only — Zero Edits Applied):**
  1. **Sensitivity to high continuous signal noise:** Synthetic Gaussian + 1/f noise stress shifted `normal_sleep` into `APNEA_EVENT` (`0.681552`).
  2. **No stuck-sensor / flatline rejection & extreme constant-signal extrapolation:** Constant low-SpO₂/HR flatlines (`std=0`) pass as `VALID` and yield very low probabilities (`0.099070` at `88% / 72 BPM`, `0.000006` at `50% / 30 BPM`) because the linear decision boundary relies heavily on `spo2_min` (`-4.893`), `spo2_mean` (`+1.653`), and `spo2_std` (`-1.851`) calibrated on dynamic PSG waveforms.
  3. **Threshold comparison vs. 6-decimal API rounding:** Unrounded threshold check `>= 0.50` happens before `round(prob, 6)`, so raw `0.4999996` serializes `confidenceScore=0.5` with `NORMAL`/`COMPLETED`.
  4. **Duplicate 1s-bucket row overwrite:** Later partial-null reading (`spo2=None, hr=66`) sharing a 1s bucket overwrites prior bucket `SpO2` to `np.nan`.
  5. **Ingestion vs. Sidecar bounds gap:** Ingestion permits `SpO2 [40, 100]` / `HR [20, 250]`, whereas the sidecar sanitizes `[50, 100]` / `[30, 220]` to `np.nan`.

---

## 23. Explicit NOT VERIFIED Items

1. **Independent clinical predictive accuracy (`AUROC`, `AUPRC`, sensitivity, specificity, PPV, NPV):** **`NOT VERIFIED — NO SUITABLE INDEPENDENT LABELLED VALIDATION SET AVAILABLE.`**
2. **External generalizability across hardware PPG sensors / wearables, multi-center cohorts, demographics, or comorbid cardiopulmonary populations:** **`NOT VERIFIED.`** (Trained solely on 50 retrospective PSG subjects.)
3. **Clinically calibrated probability estimates:** **`NOT VERIFIED` (`"Probability calibration has not been established."`).**
4. **Long-duration stability / sustained high-rate saturation testing (>4 concurrent HTTP clients or hours-long soak):** Bounded 4-worker concurrency (`40` calls) verified; larger load profiles **`NOT VERIFIED`**.

---

## 24. Final Model Readiness Assessment & Machine-Readable Evidence

1. **Technically Validated:** Artifact integrity (`5/5` SHA-256), pipeline composition, 16-feature contract alignment, 1 Hz causal signal sanitization, `VALID`-only quality gating (`0` leaked inferences across `14/14` tests), deterministic reproducibility, threshold semantics, live FastAPI sidecar parity, sub-25ms warm HTTP `p95` latency, and strict parameter immutability.
2. **Independent Predictive Accuracy:** **Not evaluated** due to the absence of an independent held-out labelled validation dataset.
3. **Probability Calibration:** **Not established** (raw logistic sigmoid scores only; historical OOF `ECE = 8.03%`).
4. **Input-Quality Gating Reliability:** **Verified reliable** against coverage (`>= 80%`, `>= 50%`), gap (`<= 5s`, `<= 15s`), empty, and out-of-range gating rules (`0` leaks). However, it does not detect stuck zero-variance flatlines.
5. **Reproducibility:** **Verified 100% deterministic** (`0.0` direct diff, `120/120` repeated identical outputs across multiple fixtures).
6. **Runtime Performance:** **Suitable** for Stage 4 architecture (`~0.56 ms` model-only, `~15.4 ms` HTTP round-trip vs. `10 s` stride & `5 s` read timeout).
7. **Key Limitations Remaining:** No external dataset validation; uncalibrated score outputs; noise sensitivity under heavy ambulatory artifacts; no stuck-sensor filter; single-window event overlap scoring without peak-trough multi-event segmentation.
8. **Software Integration Readiness:** **Technically ready as an unvalidated research/educational ML component (`phase7_model_c:1.0.0`)** behind the existing Stage 4 architecture and non-diagnostic disclaimers (`"Model output only. This is not a diagnosis."`). **Not clinically validated for diagnostic or clinical decision-making use.**

### Approved Machine-Readable Evidence Artifacts (`docs/qa/evidence/step2f/`)

- [model_validation_summary.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/model_validation_summary.json)
- [feature_schema_audit.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/feature_schema_audit.json)
- [latency_benchmark.csv](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/latency_benchmark.csv)
- [quality_gate_results.csv](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/quality_gate_results.csv)
