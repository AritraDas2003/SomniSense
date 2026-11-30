# SOMNISENSE — Phase 3D-C: MESA Confirmatory External Evaluation Protocol

**Phase:** 3D-C (Pre-Registered Protocol — Locked Prior to NSRR Data Receipt)  
**Policy Manifest:** [mesa_exception_policy.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/mesa/mesa_exception_policy.json)  
**Execution Runner:** [mesa_validation_runner.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_validation_runner.py)  

---

## 1. Pre-Registered Primary Hypothesis & Non-Modification Lock

- **Objective:** Obtain statistically powered external confirmatory estimates of frozen Model C v1.0.0 (`threshold = 0.50`) and Phase 3B Sensor Quality Engine (`phase3b_sqe:1.0.0`) on independent multi-center community PSGs (`MESA Sleep`, `N <= 2,056`) **without** retraining, recalibrating weights, or tuning thresholds prior to primary reporting.
- **Artifact Freeze Guard:** Before scoring any subject, the runner verifies all 5 Model C SHA-256 checksums (`feature_schema.json`, `inference.py`, `model_c_pipeline.joblib`, `model_manifest.json`, `model_metadata.json`) and aborts if any digest differs.

---

## 2. Workstream D — Pre-Registered Confirmatory Model C Metrics

Evaluated strictly on `target_primary_obstr` eligible windows (`FULL_SLEEP`, `SQE = VALID / model_eligible=True`, excluding pre-registered `1738` & `6476` and any structural failure):

- **Discrimination Metrics:** `AUROC`, `AUPRC` (`average_precision_score`).
- **Thresholded Metrics (`p >= 0.50`):** Sensitivity (Recall), Specificity, Precision (PPV), NPV, F1, Balanced Accuracy, Accuracy, TP/FP/TN/FN counts.
- **Calibration Metrics:** `Brier Score`, `Log Loss`, `Expected Calibration Error (ECE, 10 uniform bins)`, Reliability Slope/Intercept, and post-hoc intercept/slope recalibration reported strictly as *exploratory post-hoc analysis* never altering frozen primary predictions.
- **Cluster-Robust Inference:** **2,000-replicate patient-cluster bootstrap** (`seed = 42`) resampling complete subject trajectories (`subject_id`) so 95% confidence intervals respect intra-subject longitudinal correlation across `60s/10s` overlapping windows.
- **Subgroup Stratification (Cohort Phenotypes where NSRR Phenotype CSV is approved):** Age quartiles, sex, race/ethnicity (`race1c`), AHI severity strata (`<5`, `5–15`, `15–30`, `>=30`), and sleep stage (`N1/N2`, `N3/N4`, `REM`).

---

## 3. Workstream E — Pre-Registered Phase 3B Sensor Quality Audit

Replicating and extending the UCDDB Phase 3B audit cleanly onto MESA `1 Hz` signals:
1. **Clean-Sleep Specificity:** Acceptance/rejection rate across `FULL_SLEEP` **NREM Stage 3–4 (`N3/N4`)** calm baseline windows (zero respiratory events).
2. **Apnea-Resaturation False-Rejection Audit:** Proportion of positive obstructive windows (`target_primary_obstr == 1`) blocked by Phase 3B reason codes (`EXCESSIVE_SIGNAL_NOISE`, `POSSIBLE_MOTION_ARTIFACT`, `SENSOR_DRIFT_SUSPECTED`, `SIGNAL_FLATLINE`), testing whether UCDDB's `7.95%` event-window rejection reflects Nonin/1 Hz physics or general apnea resaturation slope collision (`dSpO2 > 1.5%/s` & `half_shift >= 6.5%`).
3. **`OxStatus` Cross-Tabulation:** `2 x 3` contingency matrix comparing Phase 3B SQE (`VALID` vs `BLOCKED`) against window-level `OxStatus` (`all 0`, `any 1`, `any 2`).
4. **SpO2 Overshoot / Clipping:** Explicit count of raw Nonin `SpO2 > 100.0%` or `< 50.0%` samples per recording.

---

## 4. Workstream F — Feature Distribution Shift Protocol (`Nonin` vs `Embla`)

Across all primary eligible windows:
- Compute **Population Stability Index (`PSI`)** and **2-sample Kolmogorov-Smirnov (`KS`)** statistic + percentiles (`p05, Q25, median, Q75, p95, mean, std`) for all **16 approved predictors** against the read-only Phase 7 training benchmark (`N = 96,659` windows across `50` subjects).
- Apply standard drift governance bands: `PSI < 0.10` (stable), `0.10 <= PSI < 0.25` (moderate shift), `PSI >= 0.25` (material domain shift — flag specifically `spo2_time_below_95`, `spo2_time_below_90`, `hr_sampled_rmssd`, and `hr_mean_absolute_diff`).

---

## 5. Pre-Registered Data Exception Policy (`0718`, `1013`, `2934`, `1738`, `6476`)

All subject-level rules are encoded deterministically in [mesa_exceptions.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_exceptions.py) before any MESA data download:

| Subject ID | Documented NSRR Concern | Pre-Registered Primary Policy | Deterministic Verification & Fallback Rule |
| :--- | :--- | :--- | :--- |
| **`0718`** | EDF checksum / download replacement discussion on NSRR | `VERIFY_INTEGRITY_AND_RETAIN_IF_VALID` | Verify `inspect_edf_header`, zero fatal corruption, `1 Hz SpO2/HR`, and EDF-vs-XML span `<= 60s`. Exclude with `MESA_ERR_*` only if file checks fail. |
| **`1013`** | NSRR EDF/XML tracking & re-export alignment notes | `VERIFY_ALIGNMENT_AND_RETAIN_IF_VALID` | Check `abs(EDF_duration - XML_stage_epochs * 30s) <= 60.0s` and valid stage/event parsing; exclude automatically via `MESA_ERR_ALIGNMENT_MISMATCH` if exceeded. |
| **`2934`** | NSRR EDF/XML tracking & re-export alignment notes | `VERIFY_ALIGNMENT_AND_RETAIN_IF_VALID` | Check `abs(EDF_duration - XML_stage_epochs * 30s) <= 60.0s` and valid stage/event parsing; exclude automatically via `MESA_ERR_ALIGNMENT_MISMATCH` if exceeded. |
| **`1738`** | Documented NSRR TST / XML scoring discrepancy | **`EXCLUDE_PRIMARY_SENSITIVITY_ONLY`** | Deterministically excluded from primary denominator (`MESA_PREREG_EXCLUDED_1738`); evaluated separately in exception sensitivity table. |
| **`6476`** | Documented NSRR TST / XML scoring discrepancy | **`EXCLUDE_PRIMARY_SENSITIVITY_ONLY`** | Deterministically excluded from primary denominator (`MESA_PREREG_EXCLUDED_6476`); evaluated separately in exception sensitivity table. |

Any other recording failing required channel presence (`MESA_MISSING_REQUIRED_CHANNEL_*`), `1 Hz` rate (`MESA_UNSUPPORTED_SAMPLING_RATE_*`), XML missing/empty timeline, or alignment `> 60.0s` is automatically quarantined with full reason-code logging into `mesa_exception_decisions.json`.
