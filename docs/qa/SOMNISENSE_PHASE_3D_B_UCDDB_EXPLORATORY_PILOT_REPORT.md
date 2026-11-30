# SOMNISENSE — Phase 3D-B UCDDB Exploratory Pilot Overview Report

> **CRITICAL SCIENTIFIC NOTICE: `EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION`**  
> UCDDB v1.0.0 (`N = 25` adults) differs fundamentally from Model C v1.0.0's `Tao et al.` training cohort (`8 Hz` continuous `SpO2`/`Pulse` vs `1 Hz` Embla exports, EDF `>100%` scaling overshoot, `41.4%` central respiratory events, `PB EVENT`/`POSSIBLE` annotations, `N=25` referral cohort, zero healthy controls). All metrics below are strictly exploratory research findings, **not** confirmed external clinical validity or generalizable accuracy claims.

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-B-UCDDB-EXPLORATORY-PILOT |
| **Date** | 2026-11-28 |
| **Dataset & License** | `UCDDB v1.0.0` (`https://physionet.org/content/ucddb/1.0.0/`) — **Open Data Commons Attribution License v1.0 (`ODC-By`)** |
| **Cryptographic Integrity** | `77 / 77` non-Holter files verified (`0` SHA-256 failures vs `SHA256SUMS.txt`, `768.86 MB`) in git-ignored `datasets/external/ucddb/1.0.0/` |
| **Frozen Model & SQE** | `phase7_model_c:1.0.0` (`5/5` SHA-256 unchanged) & `phase3b_sqe:1.0.0` (unchanged) |
| **Machine-Readable Evidence** | [ucddb_final_integrity_manifest.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_final_integrity_manifest.json), [ucddb_subject_level_summary.csv](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_subject_level_summary.csv), [ucddb_window_level_audit.csv](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_window_level_audit.csv) |
| **Final Verdict** | **`PHASE 3D-B PASS WITH LIMITATIONS`** |

---

## 1. Cohort Coverage & Preprocessing Architecture

All **`25 / 25`** UCDDB `.rec` EDF recordings (`21,350 s` to `27,759 s` duration each) were processed end-to-end by dynamic EDF label lookup (`SpO2 @ 8 Hz`, `Pulse @ 8 Hz`, `ECG @ 128 Hz`), yielding **`62,276`** overlapping 60-second / 10-second stride causal windows across the cohort:

- **Sleep Stage Partition (`20,789` scored `30s` epochs + `428 s` trailing unscored intervals):**
  - `FULL_SLEEP` (`|sleep - 60s| < 1e-4 s`): **`44,065` windows (`70.76%`)**
  - `WAKE_ONLY`: `10,659` (`17.12%`)
  - `MIXED_SLEEP_WAKE`: `7,453` (`11.97%`)
  - `UNKNOWN_OR_PARTIAL` (includes `15` epochs of unlisted code `'8'` + `428 s` trailing EDF ends): `99` (`0.16%`)
- **Four Causal Resampling & Preprocessing Branches Implemented Outside Production (`scripts/qa/phase3d/`):**
  1. **`block_mean_clamp` (Primary Exploratory Branch):** Causal `8 -> 1 Hz` integer-second `[t, t+1)` mean, masking `<= 0` probe-off, clamping narrowly bounded EDF quantization overshoot `(100.0, 100.1]` to `100.0`, preserving invalid buckets as `NaN`. (`60,121 / 62,276` all windows `VALID`; `43,030 / 44,065` full-sleep `VALID`.)
  2. **`block_mean_mask` (SpO₂ Overshoot Sensitivity):** Masks `> 100.0%` rather than clamping. Across all `226` `8 Hz` overshoot samples inside valid 1 Hz block runs (`243` total raw), **`0` windows were lost (`60,121 == 60,121`)** and maximum probability delta across all valid windows was **`0.0`** (`max_abs_prob_diff = 0.0`).
  3. **`decimate_first_clamp` (Instantaneous `idx % 8 == 0` Decimation):** `59,204` valid windows; mean probability difference vs `block_mean_clamp` = `0.012481` (`98.068%` binary prediction agreement at `0.50`).
  4. **`ecg_hr_sensitivity` (`128 Hz` ECG Pan-Tompkins-style causal `sosfilt` bandpass `[5,18] Hz` + adaptive threshold + ectopic filter):** `52,223` valid windows; mean probability difference vs `block_mean_clamp` = `0.093210` (`83.394%` prediction agreement) due to substantial short-term HR variance differences vs oximeter `Pulse`.

---

## 2. Summary of Key Scientific Findings Across Workstreams

1. **Feature Distribution Shift (Workstream C):** Comparing all SQE-valid UCDDB windows (`n = 43,030` in `FULL_SLEEP`, `60,121` total valid) against the `96,659` Model C training windows (`50` subjects, read-only) shows extreme structural shifts on **`hr_sampled_rmssd` (`PSI = 2.6545`, Subject-Mean `KS = 0.80, p < 1e-6`)**, **`hr_mean_absolute_diff` (`PSI = 2.1595`, `KS_s = 0.70, p < 1e-6`)**, **`spo2_rolling_baseline` (`PSI = 1.7363`, `KS_s = 0.44`)**, **`spo2_time_below_95` (`PSI = 1.5427`, `KS_s = 0.66` — median jumped `45s -> 60s` due to lower baseline + sub-percent precision)**, **`spo2_min` (`PSI = 1.4910`)**, and **`spo2_max` (`PSI = 1.3773`)**. See [Feature Distribution Shift Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_B_FEATURE_DISTRIBUTION_SHIFT_REPORT.md).
2. **Phase 3B Sensor Quality External Audit (Workstream D):**
   - **Calm NREM False-Rejection Rate Is Near Zero on Pulse:** Across `10,986` calm NREM candidates (`0` events, `SpO2 >= 93%`), **`99.99%` (`10,985 / 10,986`) passed as `TRUSTWORTHY`** (`0` flatline/freeze false rejections!) and **`100.00%` (`2,749 / 2,749`)** of deep sleep Stage 3–4 passed cleanly. *(On raw beat-to-beat ECG HR Branch 3, `6.14%` of calm NREM failed as `EXCESSIVE_SIGNAL_NOISE`.)*
   - **Critical Severe-Apnea Resaturation Collision Discovered:** Across `11,918` true `APNEA + HYPOPNEA` positive windows, **`7.95%` (`948` windows) were blocked before Model C**, escalating to **`34.13%` (`243 / 712`)** of `APNEA-M` windows and **`41.40%` (`539 / 1,302`)** of `UCDDB-025`'s sleep windows! Direct trace inspection confirmed smooth deep-desaturation recovery legs (`spo2 = 74.8–97.8%`, `mad|dSpO2| = 0.09–0.37%/s`) tripping `EXCESSIVE_SIGNAL_NOISE` (`>=1.8%/s`), `POSSIBLE_MOTION_ARTIFACT` (`>=6%/s`), and `SENSOR_DRIFT_SUSPECTED` (`>=6.5%` shift). See [Sensor Quality External Audit](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_B_SENSOR_QUALITY_EXTERNAL_AUDIT.md).
3. **Label Sensitivity & Exploratory Model Outputs (Workstreams E & F):**
   - Exploratory discrimination at `@ 0.50`: Target A Obstructive (`36,642` eval, `16.66%` prev): `AUROC = 0.8622` (`95% CI [0.8175, 0.8956]`), `Sens = 0.7217`, `Spec = 0.8386`, **`PPV = 0.4720`**, **`ECE = 0.2226` (`cal_slope = 1.6157`, `cal_intercept = -1.4044`)**. Expanding to All A+H (`41,508` eval) shifts `AUROC -> 0.8380` (`[0.7939, 0.8752]`), `Sens -> 0.6815`, while Central/Mixed-only drops to `AUROC = 0.8152`, `Sens = 0.6542`. See [Model Output Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_B_MODEL_OUTPUT_EXPLORATORY_REPORT.md) and [Label Sensitivity Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_B_LABEL_SENSITIVITY_REPORT.md).

---

## 3. Compliance, Provenance & Citation

- **ODC-By v1.0 Attribution:** Chua, E. C.-P., Heneghan, C., McNicholas, W. T., & Goldberger, A. L. (2007). *St. Vincent's University Hospital / University College Dublin Sleep Apnea Database (version 1.0.0).* PhysioNet (`https://doi.org/10.13026/C26C7D`), and PhysioNet resource citation.
- **No Unauthorized Edits:** `datasets/` remains strictly git-ignored; `ai-service/artifacts/model_c/*` `5/5` hashes match before and after; production source code and `V1`–`V8` remain untouched; `SomniSense` prototype remained read-only.
