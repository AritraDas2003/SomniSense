# SOMNISENSE — Phase 3D-A Model C 16-Feature Compatibility Matrix

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-A-FEATURE-COMPATIBILITY |
| **Date** | 2026-11-28 |
| **Authoritative Sources Traced** | Frozen [feature_schema.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/feature_schema.json), [inference.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/inference.py), [model_metadata.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/model_metadata.json), [signal_processing.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py), and read-only prototype `feature_extractor.py` / `baseline_estimator.py` / `quality_classifier.py` |

---

## 1. Ground-Truth Feature Pipeline Specification (`Tao et al.` -> Model C v1.0.0)

Every frozen feature was traced directly to `SomniSense/preprocessing/phase7_sliding_window/feature_pipeline.py` and `phase5_feature_extraction/{feature_extractor.py, baseline_estimator.py, quality_classifier.py}`, which match [signal_processing.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py) mathematically:

- **Input Grid & Quality Precondition:** Continuous `1 Hz` integer-second array over `[t_end - 360, t_end)`, with valid bounds `SpO2 in [50.0, 100.0] %` and `HR in [30.0, 220.0] BPM`. In the 60s window `[t_end - 60, t_end)`, BOTH channels must independently satisfy `valid_samples >= 48` (`80%`) and `longest_gap <= 5 s`.
- **Pipeline Transforms (Frozen `model_c_pipeline.joblib`):** `SimpleImputer(strategy="median")` -> `StandardScaler(with_mean=True, with_std=True)` -> `LogisticRegression(penalty="l2", C=1.0, solver="lbfgs")`, threshold `0.50` on unrounded `float64` `probs[0, 1]`.

| # | Predictor Name | Unit | Formula / Derivation (from `feature_extractor.py` & `signal_processing.py`) | Signal & Causal Context | Schema Mean ± SD `[Min, Max]` | Null Policy in Training (`N=96,659`) |
|---:|---|---|---|---|---|---|
| **1** | `spo2_mean` | `%` | Arithmetic mean `np.mean(valid_spo2)` in `[t_end-60, t_end)` | `1 Hz SpO2`, `60s` | `92.632 ± 3.418` `[65.03, 99.30]` | Non-null (`0` NaNs); `VALID` requires `>=48/60`; median imputer `93.583` |
| **2** | `spo2_min` | `%` | `np.min(valid_spo2)` in `[t_end-60, t_end)` | `1 Hz SpO2`, `60s` | `89.854 ± 6.326` `[53.00, 98.00]` | Non-null (`0` NaNs); median imputer `92.0` |
| **3** | `spo2_max` | `%` | `np.max(valid_spo2)` in `[t_end-60, t_end)` | `1 Hz SpO2`, `60s` | `95.129 ± 1.760` `[79.00, 100.00]` | Non-null (`0` NaNs); median imputer `95.0` |
| **4** | `spo2_std` | `%` | Sample std `np.std(valid_spo2, ddof=1)` (`0.0` if `n_valid < 2`) | `1 Hz SpO2`, `60s` | `1.696 ± 2.093` `[0.00, 18.49]` | Non-null (`0` NaNs); median imputer `0.7507` |
| **5** | `spo2_rolling_baseline` | `%` | Window median of causal 1 Hz series `B(t)` where `B(t)` = `90th percentile` over `[t-299, t]` valid SpO2 iff `valid >= 240` AND post-gap-(`>5s`) streak `>= 60` | `1 Hz SpO2`, `360s` (`t_end-360`..`t_end-1`) | `95.044 ± 1.565` `[85.00, 100.00]` | **Nullable** (`176` NaNs = `0.182%` warmup); median imputer `95.0` |
| **6** | `spo2_max_desaturation_depth` | `%` | `max_{t in W}( max(0.0, B(t) - SpO2(t)) )` across pairs where both `B(t)` & `SpO2(t)` non-NaN | `1 Hz SpO2`, `360s` | `5.198 ± 6.142` `[0.00, 40.00]` | **Nullable** (`176` NaNs = `0.182%`); median imputer `3.0` |
| **7** | `spo2_time_below_90` | `s` | Count of valid 1 Hz samples `< 90.0%` (`np.sum(valid_spo2 < 90.0)`) | `1 Hz SpO2`, `60s` | `8.304 ± 14.810` `[0.00, 60.00]` | Non-null (`0` NaNs); median imputer `0.0` |
| **8** | `spo2_time_below_95` | `s` | Count of valid 1 Hz samples `< 95.0%` (`np.sum(valid_spo2 < 95.0)`) | `1 Hz SpO2`, `60s` | `37.042 ± 23.256` `[0.00, 60.00]` | Non-null (`0` NaNs); median imputer `45.0` |
| **9** | `hr_mean` | `BPM` | `np.mean(valid_hr)` in `[t_end-60, t_end)` | `1 Hz HR`, `60s` | `64.165 ± 9.374` `[38.17, 107.30]` | Non-null (`0` NaNs); median imputer `63.567` |
| **10** | `hr_min` | `BPM` | `np.min(valid_hr)` in `[t_end-60, t_end)` | `1 Hz HR`, `60s` | `57.879 ± 9.184` `[30.00, 97.00]` | Non-null (`0` NaNs); median imputer `57.0` |
| **11** | `hr_max` | `BPM` | `np.max(valid_hr)` in `[t_end-60, t_end)` | `1 Hz HR`, `60s` | `71.898 ± 11.645` `[40.00, 123.00]` | Non-null (`0` NaNs); median imputer `71.0` |
| **12** | `hr_std` | `BPM` | Sample std `np.std(valid_hr, ddof=1)` (`0.0` if `n_valid < 2`) | `1 Hz HR`, `60s` | `3.655 ± 2.663` `[0.225, 23.27]` | Non-null (`0` NaNs); median imputer `2.847` |
| **13** | `hr_range` | `BPM` | `hr_max - hr_min` | `1 Hz HR`, `60s` | `14.019 ± 9.835` `[1.00, 73.00]` | Non-null (`0` NaNs); median imputer `11.0` |
| **14** | `hr_slope` | `BPM/s` | `np.cov(t_rel, valid_hr)[0, 1] / np.var(t_rel)` across valid samples in `[0, 60)` (`0.0` if `var_t == 0`) | `1 Hz HR`, `60s` | `0.0004 ± 0.111` `[-1.088, 0.905]` | Non-null (`0` NaNs); median imputer `-0.000339` |
| **15** | `hr_sampled_rmssd` | `BPM` | `sqrt(mean((HR[i+1] - HR[i])^2))` on adjacent 1s valid pairs (`|Δt - 1.0| < 1e-3`, requires `>=20` pairs else `NaN`) | `1 Hz HR`, `60s` | `1.697 ± 1.460` `[0.130, 20.17]` | Non-null after `<20`-pair guard in `VALID`; median imputer `1.315` |
| **16** | `hr_mean_absolute_diff` | `BPM` | `mean(|HR[i+1] - HR[i]|)` on adjacent 1s valid pairs (`>=20` pairs else `NaN`) | `1 Hz HR`, `60s` | `0.875 ± 0.628` `[0.017, 11.80]` | Median imputer `0.729` |

---

## 2. Dataset Compatibility Matrix (All 16 Approved Features)

**Policy:** Neither surrogate features nor silent HR algorithm substitutions (e.g., running an ad-hoc QRS detector to replace native 1 Hz HR exports) are permitted for *strict* Model C v1.0.0 validation.

| Feature | SHHS (`SHHS-1` / `SHHS-2`) | MESA Sleep (`2,056` PSGs) | UCDDB v1.0.0 (`25` PSGs, Verified) | Exact Embla `Tao et al.` Reproduction Possible? |
|---|---|---|---|---|
| **1. `spo2_mean`** | `SaO2/SpO2` (`1 Hz` Nonin) | `SpO2` (`1 Hz` Nonin, `OxStatus` valid) | `SpO2` (`8 Hz` EDF float -> must resample `8->1 Hz` & clamp `<=100.056%`) | **SHHS/MESA:** Conditional (oximeter smoothing/precision differs vs Embla). **UCDDB:** No (requires resampling + clamping). |
| **2. `spo2_min`** | `SaO2/SpO2` (`1 Hz`, mask `0`/padding) | `SpO2` (`1 Hz`, mask invalid/out-of-range) | `SpO2` (`8 Hz` -> block/point decimation changes nadir if smoothed) | Sensitivity to `8->1 Hz` aggregation in UCDDB (`spo2_min` weight `-4.89` is Model C's largest!). |
| **3. `spo2_max`** | `SaO2/SpO2` (`1 Hz`) | `SpO2` (`1 Hz`) | `SpO2` (`8 Hz`, `243` samples `100.001–100.056%` overshoot) | UCDDB EDF scaling requires `[100.0, 100.1)` epsilon clamp or rejection; SHHS/MESA require EDF header verification. |
| **4. `spo2_std`** | `SaO2/SpO2` (`1 Hz`) | `SpO2` (`1 Hz`) | `SpO2` (`8 Hz` float vs training integer `%`) | Integer vs sub-percent float + Nonin averaging alters `spo2_std` (`coef=-1.85`). |
| **5. `spo2_rolling_baseline`** | `SaO2/SpO2` (`1 Hz`, `360s` context) | `SpO2` (`1 Hz`, `360s` context) | `SpO2` (`8->1 Hz`, `360s` context) | Exact Python/Streaming causal quantile formula reproducible once `1 Hz` grid exists; input precision differs. |
| **6. `spo2_max_desaturation_depth`** | Derived identically from (5) & `1 Hz SaO2` | Derived identically from (5) & `1 Hz SpO2` | Derived from resampled `1 Hz SpO2` | Conditional on input SpO2 calibration/averaging window across cohorts. |
| **7. `spo2_time_below_90`** | Count `<90.0%` on `1 Hz SaO2` | Count `<90.0%` on `1 Hz SpO2` | Count `<90.0%` on `1 Hz` resampled `SpO2` | Exact count formula; subject to SpO2 sensor calibration offset across cohorts. |
| **8. `spo2_time_below_95`** | Count `<95.0%` on `1 Hz SaO2` | Count `<95.0%` on `1 Hz SpO2` | Count `<95.0%` on `1 Hz` resampled `SpO2` | Exact count formula; note UCDDB float `94.95%` vs training integer `95%` rounding shifts boundary! |
| **9. `hr_mean`** | SHHS-1 `H.R.` (`1 Hz` ECG) / SHHS-2 `PR` (`1 Hz`) | `HR` (`1 Hz` Nonin oximeter) | `Pulse` (`8->1 Hz`) *or* exploratory `128 Hz ECG` | **SHHS:** Mixed ECG-HR vs pulse-PR across visits. **MESA:** Oximeter `HR`. **UCDDB:** **No exact training HR match.** |
| **10. `hr_min`** | `H.R.` / `PR` (`1 Hz`) | `HR` (`1 Hz`) | `Pulse` (`8->1 Hz`, `0–8.12%` OOB dropouts) | Subject to outlier/drop masking & `8->1 Hz` decimation in UCDDB. |
| **11. `hr_max`** | `H.R.` / `PR` (`1 Hz`) | `HR` (`1 Hz`) | `Pulse` (`8->1 Hz`, spikes up to `247.93 BPM`) | Same as above; `[30, 220]` sanitization filters spikes >220 BPM. |
| **12. `hr_std`** | `H.R.` / `PR` (`1 Hz`) | `HR` (`1 Hz`) | `Pulse` (`8->1 Hz`) smoothed | Altered by device smoothing/averaging filter vs Embla HR. |
| **13. `hr_range`** | `H.R.` / `PR` (`1 Hz`) | `HR` (`1 Hz`) | `Pulse` (`8->1 Hz`) smoothed | Sensitive to oximeter damping of brief arousal tachycardia peaks. |
| **14. `hr_slope`** | OLS slope over valid `1 Hz` points in `60s` | OLS slope over `1 Hz HR` | OLS slope over resampled `1 Hz Pulse` | Exact OLS formula; magnitude damped if source PR is smoothed. |
| **15. `hr_sampled_rmssd`** | Adjacent 1s diffs (`H.R.` vs `PR` differ materially!) | Adjacent 1s diffs (`1 Hz` oximeter `HR`) | Adjacent 1s diffs of `8->1 Hz` `Pulse` | **High sensitivity to HR estimator:** 1s sample-to-sample variance differs strongly between ECG R-R interpolation, Embla HR, and Nonin/Jaeger oximeter PR. |
| **16. `hr_mean_absolute_diff`** | Adjacent 1s diffs (`H.R.` vs `PR`) | Adjacent 1s diffs (`1 Hz HR`) | UCDDB empirical median `0.452 BPM` vs training `0.729 BPM` (`-38%`) | **Empirically shifted on UCDDB.** Cannot satisfy identical 1 Hz HR generation equivalence. |

---

## 3. Dataset Compatibility Classifications

1. **UCDDB v1.0.0:** **`NOT COMPATIBLE FOR STRICT MODEL C v1.0.0 VALIDATION`**
   - *Reason:* Native `SpO2` & `Pulse` channels are `8 Hz` (requiring `8->1 Hz` downsampling and `>100.0%` EDF quantization clamping), empirical 1 Hz `Pulse` differences are shifted (`median |ΔHR| = 0.452 vs 0.729 BPM`), and extracting HR from `128 Hz ECG` requires an external QRS algorithm not part of Model C v1.0.0.
   - *Permitted Role:* Exploratory technical feasibility & Phase 3B false-rejection pilot (`1 Hz` center/decimated sample + exploratory QRS sensitivity documented separately).
2. **MESA Sleep (`N = 2,056`):** **BEST FUTURE CONFIRMATORY CANDIDATE (`PENDING NSRR ACCESS & EDF HEADER AUDIT`)**
   - Native `1 Hz SpO2` + `1 Hz HR` + `1 Hz OxStatus` match Model C's 1 Hz signal-input contract without sub-second resampling or external QRS detection, though oximeter `HR` smoothing differences (`Nonin` vs `Embla`) and subgroup feature shifts (`PSI`/`KS`) must still be measured in Phase 3D-B.
3. **SHHS (`N = 5,804` / `2,651`):** **HETEROGENEOUS / VISIT-STRATIFIED CANDIDATE (`PENDING NSRR ACCESS`)**
   - Evaluate **SHHS-1** (`SaO2 @ 1 Hz` + `H.R. @ 1 Hz`) separately from **SHHS-2** (`PR @ 1 Hz`), filtering EDFs dynamically by verified presence of valid 1 Hz oximetry + HR channels without merging across repeated visits.
