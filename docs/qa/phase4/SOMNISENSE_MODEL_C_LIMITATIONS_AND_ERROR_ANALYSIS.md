# SOMNISENSE — Phase 4 Model C (`phase7_model_c:1.0.0`) Limitations & Error Analysis Audit

| Audit Field | Verified Value |
|---|---|
| **Audit Target** | Frozen Phase 7 Model C (`phase7_model_c:1.0.0`, `ai-service/artifacts/model_c/`) |
| **Algorithm** | `Pipeline(SimpleImputer(median), StandardScaler(), LogisticRegression(L2, C=1.0, lbfgs, max_iter=1000))` |
| **Contract** | `16` causal features, `1 Hz` SpO2 + HR, `60s` window, `10s` stride, `360s` context, `@0.50` fixed threshold |
| **Frozen Integrity Status** | **`5/5` SHA-256 CHECKSUMS EXACTLY MATCHED (UNMODIFIED)** |

---

## 1. Model C Architecture & Frozen Artifact Integrity

All five authoritative Model C artifacts in `ai-service/artifacts/model_c/` were hashed freshly on 2026-11-29 via `Get-FileHash -Algorithm SHA256` and match the frozen Gate 7 baseline identically:

| Artifact | Verified On-Disk SHA-256 | Matches Baseline | Runtime Guard |
|---|---|---:|---|
| `feature_schema.json` | `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7` | Yes | Checked on `ModelCEngine.__init__()` |
| `inference.py` | `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB` | Yes | Imported directly + verified predictor list |
| `model_c_pipeline.joblib` | `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA` | Yes | Checked on `ModelCEngine.__init__()` |
| `model_manifest.json` | `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418` | Yes | Audited offline |
| `model_metadata.json` | `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714` | Yes | Intercept `0.28772939`, `81` iterations |

`APPROVED_16_PREDICTORS` matches 100% identically across `feature_schema.json`, `inference.py`, `signal_processing.py`, and `model_metadata.json`. Deferred Model D features (`cross_correlation_hr_spo2_lag0`, `lag10`, `lag20`, which required `20s` forward look-ahead) remain completely absent.

---

## 2. Feature Engineering & Mathematical Code Audit (`signal_processing.py` vs Training `feature_extractor.py`)

Every predictor in `extract_16_features` ([signal_processing.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L419-L524)) was audited line-by-line against the original read-only training extractor ([feature_extractor.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense/preprocessing/phase5_feature_extraction/feature_extractor.py#L8-L165)):

| # | Predictor | Exact Definition (`extract_16_features`) | Causal? | Standardized Weight | Audited Quirk / Vulnerability |
|:-:|:---|:---|:-:|---:|:---|
| 1 | `spo2_mean` | `np.mean(valid_spo2)` | Yes | `+1.6533` | **Collinear sign flip:** Positive weight despite hypoxia association because strongly negative `spo2_min` (`-4.8935`) absorbs nadir depth |
| 2 | `spo2_min` | `np.min(valid_spo2)` | Yes | `-4.8935` | Dominant single predictor; vulnerable to single-sample downward glitch or probe smoothing |
| 3 | `spo2_max` | `np.max(valid_spo2)` | Yes | `+0.8561` | Saturates at `100%`; collinear with `spo2_mean` & `spo2_std` |
| 4 | `spo2_std` | `np.std(valid_spo2, ddof=1)` | Yes | `-1.8506` | Negative sign counterbalances extreme nadir spread; very sensitive to device filtering |
| 5 | `spo2_rolling_baseline` | Median of `[300..359]` 300s 90th-pct (`>=240` valid, `>=60s` post-gap streak) | Yes | `+0.1305` | Needs `>= 240/300` prior context; missing context yields `NaN` -> `SimpleImputer(median=95.0)` silently! |
| 6 | `spo2_max_desaturation_depth` | `max(max(0, baseline[t] - spo2[t]))` | Yes | `-0.5690` | Falls back to `NaN` -> `SimpleImputer(median=3.0)` if `baseline_window` is all `NaN`; collinear sign inversion with `spo2_min` |
| 7 | `spo2_time_below_90` | `float(np.sum(valid_spo2 < 90.0))` *(unit: seconds `0..60`)* | Yes | `+0.2053` | **Unscaled partial-window count (`AUD-006`):** `48/60` valid window caps max at `48s` instead of scaling to `60s` |
| 8 | `spo2_time_below_95` | `float(np.sum(valid_spo2 < 95.0))` *(unit: seconds `0..60`)* | Yes | `+0.6591` | Unscaled count (`AUD-006`) + extreme `PSI` sensitivity to baseline calibration (`94% vs 95%` boundary) |
| 9 | `hr_mean` | `np.mean(valid_hr)` | Yes | `-1.6093` | Shifts strongly across age, beta-blocker use, and resting fitness |
| 10 | `hr_min` | `np.min(valid_hr)` | Yes | `+0.6465` | Opposite sign to `hr_mean`; encodes intra-window brady/tachy swing with `hr_max` |
| 11 | `hr_max` | `np.max(valid_hr)` | Yes | `+0.8490` | Pulse oximetry averaging attenuates sharp tachycardia spikes relative to ECG |
| 12 | `hr_std` | `np.std(valid_hr, ddof=1)` | Yes | `-0.0551` | Near-zero residual weight alongside `hr_range` |
| 13 | `hr_range` | `hr_max - hr_min` | Yes | `+0.4016` | Sensitive to single beat/motion outlier inside `[30, 220]` |
| 14 | `hr_slope` | `cov(rel_times, valid_hr)[0,1] / var(rel_times)` | Yes | `+0.0662` | **Mismatched `ddof` (`AUD-006`):** `np.cov` (`ddof=1`) / `np.var` (`ddof=0`) inflates OLS slope by `N/(N-1)` (`1.01695x` at `60s`). Preserved verbatim from training `feature_extractor.py:140-142` for train/inference parity! |
| 15 | `hr_sampled_rmssd` | `sqrt(mean(diff^2))` for strictly adjacent `1s` pairs (`>=20` pairs) | Yes | `-0.0776` | **Extreme cross-device instability (`UCDDB PSI = 2.6545`):** strongly altered by pulse vs ECG smoothing and quantization |
| 16 | `hr_mean_absolute_diff` | `mean(|diff|)` for strictly adjacent `1s` pairs (`>=20` pairs) | Yes | `+0.1661` | **Extreme cross-device instability (`UCDDB PSI = 2.1595`):** shifts predicted scores upward by ~`+0.10` under noisier/beat-to-beat HR (`UCDDB B3`) |

**Causality & Leakage Verification (`signal_processing.py` & `grid_engine.py`):** Zero future look-ahead exists in online extraction. All windows `[w_start, w_end)` read strictly `<= w_end`, and `StreamingRollingBaseline` warms up only on strictly historical `[ctx_start, t]` buffers.

---

## 3. Training & Cross-Validation Integrity Audit

Direct inspection of `SomniSense/train_model_c_combined.py`, `preprocessing/phase7_sliding_window/train_model_c.py`, `fit_final_model_c.py`, and `PHASE7_GATE5_MODEL_C_TRAINING_REPORT.md` establishes:

1. **Verified Anti-Leakage Strengths (`Phase 7`):**
   - **Strict Patient-Disjoint Outer Folds:** 5 folds (`10` held-out test patients / `40` train patients each), verified zero intersection (`assert len(set(test_pids) & set(train_pids)) == 0`). Overlapping `60s/10s` windows of a patient never split across train and test.
   - **Fold-Scoped Imputation & Scaling:** `SimpleImputer` and `StandardScaler` fit inside each training fold only.
   - **Patient-Clustered Resampling:** Reported Gate 5 `1,000`-replicate cluster bootstrap respected intra-subject autocorrelation across overlapping `83.3%` sliding windows.
2. **Audit Gaps & Unverified Training Limitations:**
   - **Dual-Eligibility Filtering & Unbalanced Severity (`N=50`):** Of `163,540` total Phase 7 windows, only `96,659` (`59.10%`) entered evaluation (`49,382` positives = **`51.09%`** vs `47,277` negatives = `48.91%`). Evaluating a model fitted on an artificially balanced (`~51%` positive) referral cohort guarantees prior-odds intercept inflation (`intercept = +0.2877`) in real screening populations (`10%–25%` window prevalence).
   - **Feature Selection / Exploratory Analysis on Full 50-Patient Cohort (`AUD-016` Leakage Subtlety):** While fold scaling/imputation was fold-isolated, the Phase 5B/6B predictor whitelist and Formulation C `10.0s` target criteria were derived over the full 50-patient `Sleep_Apnea_Dataset` before Gate 5 CV, and original clinical metadata (`Sleep_Apnea_Dataset/*.csv/*.json` origin, device make, patient age/sex/BMI/AHI distribution) is **`UNVERIFIED`** from model metadata alone.
   - **Final Serialized Model Consumes 100% of Cohort (`50/50`):** `fit_final_model_c.py` refits `model_c_pipeline.joblib` on all `96,659` windows, leaving **zero** internal held-out clinical test split inside the SOMNISENSE workspace.

---

## 4. Historical vs Phase 3B Error-Case Status Matrix

| Historical Failure Case (Step 2F / 2G) | Current Mechanism (`Phase 3B` + `Model C`) | Audit Classification | Residual Vulnerability |
|---|---|---|---|
| Plausible SpO2 flatlines (`97/64`, `88/72`, `50/30`) yielding `NORMAL` | `sensor_quality.py` blocks `88/72` (`B2`), `50/30` (`B3`), & discordant single-channel (`B4/B5`) | **MITIGATED** | Benign `97/64` (`B1`) passes unconditionally even over full `360s` (`joint_extended_freeze_seconds = 180` unused, `AUD-002`) |
| Heavy continuous noise (`B6_HEAVY_NOISE_1F`) yielding `APNEA_EVENT` (`0.9992`) | `EXCESSIVE_SIGNAL_NOISE` & `POSSIBLE_MOTION_ARTIFACT` block high-variance jitter | **FIXED (Synthetic)** / **MITIGATED (Physiology)** | Same threshold rejects real fast apnea recoveries (`AUD-001`) |
| Rapid desaturation & steep recovery | `spo2_min` + `spo2_std` + SQE interaction | **UNRESOLVED (`AUD-001`)** | `7.95%` of positive UCDDB A+H windows (`34.13%` `APNEA-M`) blocked by SQE prior to Model C |
| Incomplete `1Hz` partial-null streams (`C1/C2`) | Channel-wise bucket aggregation in `signal_processing.py` preserves sibling channel | **FIXED (`AUD-011`)** | Valid `48/60` partial windows still bias unscaled `spo2_time_below_*` counts (`AUD-006`) |
| Out-of-model values `[40,50)` / `[20,30)` (`B9`) | Segregated as `OUT_OF_MODEL_RANGE` -> blocked from `predict_proba` & backfill | **FIXED (`AUD-011`)** | Upstream gateway still accepts `[40, 100]` at ingestion for persistence consistency |
| Sleep-stage transition / Awake false positives | Model trained strictly on `is_full_sleep_window`; `Model C` has no EEG/sleep detector | **UNRESOLVED (`AUD-008`)** | Awake movement/breath-holding triggers predictions unless upstream sleep gating exists |
| Respiratory-event boundaries (`0 < overlap < 10s`) | Excluded from binary benchmark training; runtime emits continuous window predictions | **UNRESOLVED (Evidence)** | Borderline behavior uncharacterized in live deployment without labelled continuous PSG reference |

---

## 5. Calibration, Threshold Interpretation & Generalization Evidence

1. **Calibration Is NOT Established:** Neither `model_c_pipeline.joblib` nor `inference.py` contains Platt scaling, isotonic regression, or prior-odds adjustment. Both in-cohort (`ECE = 8.03%`, Step 2F) and external UCDDB exploratory scoring (`ECE = 0.2226` `Target A`, `0.1492` `Target B`, `0.3120` `ECG-HR`) demonstrate severe probability miscalibration driven by the `+0.2877` `51.09%`-prevalence intercept and cross-device feature shifts.
2. **Required Semantic Distinction:**
   - **Model C output (`confidenceScore`)** = uncalibrated sigmoid of a regularized linear logit fitted on `51.09%`-prevalence windows. It MUST **NOT** be called a "calibrated apnea probability" or a "diagnostic certainty".
   - **Class output (`APNEA_EVENT` / `NORMAL` at `@ 0.50`)** = window-level *screening flag for operator review*, **not** clinical OSA/CSA diagnosis or automated AHI staging.
3. **Generalization Status (`N=50` Train, `N=25` UCDDB, `N=0` MESA):**
   - **Gate 5 Internal 5-Fold CV (`N=96,659`, `50` patients):** `AUROC = 0.8500` (`[0.8032, 0.8859]`), `AUPRC = 0.8176`, `Sens = 0.7283`, `Spec = 0.8473`, `Brier = 0.1605` (high baseline prevalence `51.09%`).
   - **UCDDB Exploratory Pilot (`N=25` nights, `8 Hz` resampled, strictly non-confirmatory):** `Target A Obstr` (`36,642` valid, `16.66%` prev): `AUROC = 0.8622` (`[0.8175, 0.8956]`), `Sens = 0.7217`, `Spec = 0.8386`, `PPV = 0.4720`, **`ECE = 0.2226`**; `Target B All A+H` (`41,508` valid): `AUROC = 0.8380`, **`ECE = 0.1492`**. Cannot support population generalization claims due to `8 Hz` resampling mismatch, `N=25` power limits, and `41.4%` central/mixed event share.
   - **MESA Sleep Confirmatory Pipeline (`N <= 2,056` target):** Code and pre-registered protocol are ready (`6/6` unit tests + `--dry-run` verified), yet **zero real MESA recordings have been accessed or evaluated** (`MESA_ACCESS_NOT_GRANTED`).

---

## 6. Model Successor Recommendations (Model C v2.0 / Research Roadmap — Post-Project `P3`)

1. **Execute Pre-Registered MESA Confirmatory Evaluation** upon human NSRR DUA approval before modifying any Model C weight.
2. **Fix Collinear Feature Engineering & Unscaled Counts in `v2.0`:** Normalize `spo2_time_below_*` by valid window fraction (`x 60 / n_valid`), standardize `hr_slope` (`ddof=1` or pure `np.polyfit`), remove redundant collinear features or inspect elastic-net regularization, and consider robust pulse-rate jitter smoothing invariants (`Nonin` vs `Embla` vs wearable PPG).
3. **Out-of-Fold Probability Recalibration & Dual Operating Points:** Fit Platt / temperature scaling via held-out patient clusters for target community prevalence (`~15%–25%` window burden) alongside adjustable screening sensitivity vs specificity thresholds.
4. **Sleep-Wake Gating / Model D Evaluation:** Add wearable actigraphy/PPG sleep-onset gating so awake artifacts do not generate false-positive `APNEA_EVENT` bursts.
