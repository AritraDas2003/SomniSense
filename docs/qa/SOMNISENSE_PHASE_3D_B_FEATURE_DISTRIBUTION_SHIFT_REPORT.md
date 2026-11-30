# SOMNISENSE — Phase 3D-B Feature Distribution Shift Report (`UCDDB` vs `Model C` Training Cohort)

> **CRITICAL SCIENTIFIC NOTICE: `EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION`**

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-B-FEATURE-SHIFT |
| **Date** | 2026-11-28 |
| **Training Reference Cohort (Read-Only)** | `N = 96,659` Gate 4 benchmark windows across `50` patients (`Tao et al.` Embla `1 Hz` exports) |
| **External Pilot Cohort** | `UCDDB v1.0.0` (`25` subjects; `B1 block_mean`: `n=60,121` SQE-valid windows; `B2 decimate`: `59,204`; `B3 ecg_hr`: `52,223`) |
| **Evidence File** | [ucddb_feature_distribution_summary.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_feature_distribution_summary.json) |

---

## 1. Statistical Methodology Caveat

Because sliding windows (`60s` duration, `10s` stride) overlap **`83.33%`**, window-level Kolmogorov–Smirnov p-values treat correlated adjacent epochs as i.i.d. and are **anticonservative**. Consequently, alongside window-level **PSI** (`10` quantile bins clipped at `1e-6`) and **`KS_win`**, we compute **participant-level mean `KS_subj`** comparing **`25` UCDDB subject means vs `50` training subject means**.

---

## 2. Full 16-Feature Distribution Comparison Table

| Feature | Train Mean / Med (`SD`) | `B1` Block-Mean (`SD`) | `B1` PSI | `B1` `KS_win` | `B1` `KS_subj` (`p`) | `B2` Decim PSI | `B3` ECG-HR Med (`PSI`) | Primary Cause of Shift |
|---|---|---|---:|---:|---:|---:|---:|---|
| **`spo2_mean`** | `92.632 / 93.583` (`3.418`) | `92.368 / 92.634` (`1.891`) | **`0.711`** | `0.255` | `0.30` (`0.093`) | `0.712` | `92.650` (`0.763`) | Lower resting SpO₂ baseline + sub-`%` float resolution |
| **`spo2_min`** | `89.854 / 92.000` (`6.326`) | `90.738 / 90.969` (`2.671`) | **`1.491`** | `0.353` | `0.26` (`0.200`) | `1.563` | `90.975` (`1.527`) | Narrower nadir spread in UCDDB (`SD 2.67 vs 6.33`) — *largest Model C weight `-4.89`!* |
| **`spo2_max`** | `95.129 / 95.000` (`1.760`) | `93.852 / 94.101` (`1.990`) | **`1.377`** | `0.497` | **`0.46` (`0.0013`)** | `1.362` | `94.110` (`1.350`) | UCDDB cohort ~`1.3%` lower baseline saturation |
| **`spo2_std`** | `1.696 / 0.751` (`2.093`) | `0.939 / 0.679` (`0.843`) | **`0.551`** | `0.171` | **`0.34` (`0.038`)** | `0.729` | `0.679` (`0.576`) | Tighter UCDDB SD (`0.84 vs 2.09`); lower severe desaturation density |
| **`spo2_rolling_baseline`** | `95.044 / 95.000` (`1.565`) | `93.744 / 94.066` (`1.752`) | **`1.736`** | `0.538` | **`0.44` (`0.0025`)** | `1.816` | `94.086` (`1.707`) | Cohort baseline hypoxemia (`~94%` vs `~95%`) |
| **`spo2_max_desaturation_depth`** | `5.198 / 3.000` (`6.142`) | `3.027 / 2.038` (`2.538`) | **`0.572`** | `0.215` | **`0.36` (`0.024`)** | `0.778` | `2.043` (`0.613`) | Shallower average desats + fewer extremes |
| **`spo2_time_below_90`** | `8.304 / 0.000` (`14.810`) | `7.598 / 0.000` (`15.603`) | `0.022` | `0.049` | `0.24` (`0.280`) | `0.030` | `0.000` (`0.037`) | Tail distribution well aligned across cohorts |
| **`spo2_time_below_95`** | `37.042 / 45.000` (`23.256`) | `56.928 / 60.000` (`8.582`) | **`1.543`** | `0.498` | **`0.66` (`<1e-6`)** | `1.572` | `60.000` (`1.516`) | **`~1.3%` baseline shift + float `94.9% < 95.0` vs integer `95%` saturates metric at `60 s`!** |
| **`hr_mean`** | `64.165 / 63.567` (`9.374`) | `68.923 / 67.669` (`10.585`) | **`0.256`** | `0.169` | `0.28` (`0.138`) | `0.257` | `67.724` (`0.247`) | Moderate `+4.8 BPM` higher mean resting HR (`coef=-1.61` lowers raw scores) |
| **`hr_min`** | `57.879 / 57.000` (`9.184`) | `65.418 / 64.020` (`10.563`) | **`0.651`** | `0.290` | **`0.40` (`0.0082`)** | `0.647` | `61.440` (`0.199`) | Smoothed oximeter `Pulse` lifts window troughs (`65.4 vs 57.9 BPM`) |
| **`hr_max`** | `71.898 / 71.000` (`11.645`) | `73.362 / 72.638` (`11.270`) | `0.022` | `0.068` | `0.12` (`0.966`) | `0.026` | `75.294` (`0.139`) | Closely matched across cohorts |
| **`hr_std`** | `3.655 / 2.847` (`2.663`) | `2.207 / 1.752` (`1.602`) | **`0.505`** | `0.267` | **`0.56` (`3.2e-5`)** | `0.499` | **`2.692` (`0.076`)** | **Proof of oximeter PR damping (`1.75` vs ECG `2.69` vs Train `2.85`)!** |
| **`hr_range`** | `14.019 / 11.000` (`9.835`) | `7.943 / 6.643` (`5.352`) | **`0.848`** | `0.339` | **`0.60` (`5e-6`)** | `0.799` | **`11.776` (`0.035`)** | Same device smoothing effect: ECG restores training variance (`PSI=0.035`) |
| **`hr_slope`** | `0.0004 / -0.0003` (`0.111`) | `-0.0002 / -0.0004` (`0.088`) | `0.033` | `0.041` | `0.40` (`0.0082`) | `0.035` | `-0.0002` (`0.016`) | Symmetric zero-centered linear trend preserved |
| **`hr_sampled_rmssd`** | `1.697 / 1.315` (`1.460`) | `0.667 / 0.581` (`0.347`) | **`2.655`** | **`0.531`** | **`0.80` (`<1e-6`)** | **`1.665`** | **`1.655` (`0.147`)** | **Extreme (`PSI=2.65`) shift from 8 Hz `Pulse` block-mean damping; `B3 ECG` restores (`PSI=0.15`)** |
| **`hr_mean_absolute_diff`** | `0.875 / 0.729` (`0.628`) | `0.392 / 0.344` (`0.210`) | **`2.160`** | **`0.471`** | **`0.70` (`<1e-6`)** | **`1.794`** | **`1.272` (`0.817`)** | **Extreme (`PSI=2.16`) shift on `Pulse`; `B3 ECG` has higher beat jitter (`1.27` vs `0.73`)** |

---

## 3. Diagnostic Engineering Takeaways

1. **Major Shift (`PSI >= 0.25`) Affects 13 of 16 Predictors on `B1`:** Only `spo2_time_below_90` (`0.022`), `hr_max` (`0.022`), and `hr_slope` (`0.033`) stayed invariant.
2. **Oximeter `Pulse` Averaging vs ECG-Derived HR:** UCDDB's `Pulse` channel behaves like a low-pass damped trend compared to `Tao et al.`'s Embla HR: **`hr_sampled_rmssd` drops by `56%` (`1.315 -> 0.581 BPM`)**, `hr_range` drops by `40%`, and `hr_std` drops by `38%`. Switching to 128 Hz ECG QRS detection (`B3`) collapses `hr_std`, `hr_range`, and `hr_sampled_rmssd` PSI down to `0.035–0.147` — demonstrating conclusively that `Tao et al.`'s Embla HR tracked shorter-term R-R variation than oximeter `Pulse`, though raw ECG R-R without identical proprietary smoothing introduces higher sample-to-sample noise (`mad = 1.272 vs 0.729`).
3. **Sub-Percent Threshold Sensitivity (`spo2_time_below_95`):** Because Model C assigns `+0.659` standardized weight to `spo2_time_below_95` and `-4.893` to `spo2_min`, any systematic `-1.3%` calibration offset or float-vs-integer quantization shifts baseline windows markedly upward in logit space even before apnea events occur.
4. **EDF Overshoot Policy (`clamp <= 100.1` vs `mask > 100.0`) Sensitivity:** Masking `226` overshoot samples in valid runs altered `0` valid windows and yielded `0.0` max score shift ([ucddb_preprocessing_sensitivity.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_preprocessing_sensitivity.json)).
