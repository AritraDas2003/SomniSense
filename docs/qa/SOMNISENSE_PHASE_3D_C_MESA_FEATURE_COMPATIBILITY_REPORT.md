# SOMNISENSE — Phase 3D-C: MESA Feature Compatibility & Device-Transfer Report

**Phase:** 3D-C  
**Model Contract Evaluated:** Frozen Phase 7 Model C v1.0.0 (`APPROVED_16_PREDICTORS`, [signal_processing.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py))  
**MESA Signal Source:** Compumedics Somte + Nonin 8000 finger pulse oximeter (`1 Hz SpO2`, `1 Hz HR`, `1 Hz OxStatus`)  
**Training Reference:** `Tao et al.` (`Embla RemLogic`, native `1 Hz OSat` + `Heart Rate`, `N = 96,659` windows across `50` patients)  

---

## 1. Compatibility Framework

Every MESA channel and extracted predictor is evaluated along four independent compatibility dimensions matching SOMNISENSE validation standards:

1. **EXACT FORMULA COMPATIBILITY** — Does the offline pipeline run unmodified `extract_16_features` and exact `StreamingRollingBaseline` causal semantics?
2. **EXACT SAMPLING COMPATIBILITY (`1 Hz`)** — Does MESA supply native `1 Hz` discrete samples without upsampling/downsampling?
3. **CONDITIONAL MEASUREMENT COMPATIBILITY** — Does hardware/firmware difference (`Nonin 8000` oximetry vs `Embla RemLogic`) introduce smoothing, precision, or averaging-window shift that requires empirical PSI/KS audit?
4. **NOT COMPATIBLE (EXCLUDED FROM PRIMARY v1.0.0)** — Channels (`DHR`, `Pleth`, `EKG`) that violate the Model C v1.0.0 input contract and are strictly barred from primary confirmatory evaluation.

---

## 2. Channel-Level Hardware & Contract Audit

| MESA Channel / Alias | Native Rate | Expected Unit | Role in Phase 3D-C Pipeline | Compatibility Verdict |
| :--- | :--- | :--- | :--- | :--- |
| `SpO2` (`SaO2`, `O2Sat`) | `1 Hz` | `%` | Primary oxygen saturation stream sanitized by unmodified `classify_spo2_reading` (`[50.0, 100.0]`) | **EXACT SAMPLING (`1 Hz`); CONDITIONAL MEASUREMENT** (`Nonin 8000` averaging/quantization vs `Embla`) |
| `HR` (`HeartRate`, `Pulse`) | `1 Hz` | `bpm` | Primary pulse-rate stream sanitized by unmodified `classify_hr_reading` (`[30.0, 220.0]`) | **EXACT SAMPLING (`1 Hz`); CONDITIONAL MEASUREMENT** (oximetry pulse-rate smoothing vs `Embla`) |
| `OxStatus` (`Oximetry Status`) | `1 Hz` | Discrete code (`0`, `1`, `2`) | **Non-destructive** telemetry quality audit & sensitivity mask (`2` = Poor/Flat); never mutates raw primary arrays | **AUXILIARY TELEMETRY METADATA** (documented as occasionally conservative by MESA Reading Center) |
| `DHR` | Variable / derived | `bpm` | Metadata inventoried only | **NOT COMPATIBLE** (`NOT` primary Model C input; prohibited in primary scoring) |
| `Pleth` | `256 Hz` | Waveform | Metadata inventoried only | **NOT COMPATIBLE** (raw optical waveform; not Model C input) |
| `EKG` | `256 Hz` | `mV` / `uV` | Metadata inventoried only | **NOT COMPATIBLE** for primary Model C (exploratory beat-rate comparison strictly out of primary scope) |

All EDF channel selection in [mesa_edf_inventory.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_edf_inventory.py) and [mesa_signal_reader.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_signal_reader.py) uses dynamic label-alias matching and EDF `<i2` header scaling; positional channel indices are **never** hardcoded.

---

## 3. Feature-by-Feature Compatibility Matrix (All 16 Frozen Predictors)

| # | Predictor Name | Mathematical Definition (`signal_processing.py`) | Formula Status | Sampling Status (`1 Hz`) | Measurement / Device-Transfer Assessment (`Nonin 8000` vs `Embla`) |
| :-: | :--- | :--- | :--- | :--- | :--- |
| 1 | `spo2_mean` | Sample arithmetic mean over valid 60s `SpO2` samples | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — subject to Nonin vs Embla calibration offset & `integer` vs `float` EDF quantization |
| 2 | `spo2_min` | Minimum valid `SpO2` inside 60s window | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — sensitive to Nonin beat-averaging time constant (4–8s smoothing attenuates nadir depth) |
| 3 | `spo2_max` | Maximum valid `SpO2` inside 60s window | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — ceiling bounded at `100.0%`; check EDF `>100%` digital clipping behavior |
| 4 | `spo2_std` | Sample SD (`ddof=1`) of valid 60s `SpO2` | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — Nonin internal smoothing compresses high-frequency variance relative to Embla |
| 5 | `spo2_rolling_baseline` | Mean over 60s of causal 300s 90th-percentile baseline (min 240 valid, 60s warmup) | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — shifts rigidly with device baseline calibration offset and missing-gap warmup triggers |
| 6 | `spo2_max_desaturation_depth` | `max(baseline[t] - spo2[t])` across valid co-present seconds | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — heavily influenced by Nonin averaging lag and baseline step size |
| 7 | `spo2_time_below_90` | Fraction of valid window seconds with `SpO2 < 90.0` | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — clinically skewed by altitude, age, and COPD comorbidity prevalence in community MESA cohort (`PSI` check mandatory) |
| 8 | `spo2_time_below_95` | Fraction of valid window seconds with `SpO2 < 95.0` | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — UCDDB showed `PSI = 1.5427`; MESA community elders (`mean age ~69`) expected to exhibit downward baseline shift |
| 9 | `hr_mean` | Sample arithmetic mean over valid 60s `HR` samples | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — community cardiovascular age distribution + beta-blocker use expected to shift resting HR |
| 10 | `hr_min` | Minimum valid `HR` inside 60s window | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — finger oximetry misses single ectopic bradycardic beats compared to ECG |
| 11 | `hr_max` | Maximum valid `HR` inside 60s window | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — pulse-rate smoothing dampens sharp arousal tachycardia peaks |
| 12 | `hr_std` | Sample SD (`ddof=1`) of valid 60s `HR` | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — directly attenuated by Nonin 8000 moving-average filter |
| 13 | `hr_range` | `hr_max - hr_min` over valid 60s window | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — sensitive to both oximeter smoothing and motion-induced pulse drop |
| 14 | `hr_slope` | OLS linear slope (`bpm/s`) over valid timestamps `t` in `[w_start, w_end)` | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **CONDITIONAL MEASUREMENT** — low-frequency trend; comparatively robust to short averaging delays |
| 15 | `hr_sampled_rmssd` | Root-mean-square successive `1 Hz` differences (`dHR` across valid pairs) | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **HIGH CONDITIONAL RISK** — UCDDB showed `PSI = 2.6545`! High-frequency pulse smoothing vs raw beat tracking creates extreme sensitivity in `1 Hz` difference features |
| 16 | `hr_mean_absolute_diff` | Mean absolute successive `1 Hz` difference (`\|HR[t] - HR[t-1]\|`) | EXACT FORMULA COMPATIBILITY | EXACT SAMPLING (`1 Hz`) | **HIGH CONDITIONAL RISK** — UCDDB showed `PSI = 2.1595`; sensitive to Nonin quantization (`1 bpm` integer steps) vs sub-bpm resolution |

---

## 4. `OxStatus` Interaction & Non-Destructive Handling Policy

- **Observed Hardware Semantics:** MESA EDF files typically include `OxStatus` at `1 Hz` reflecting Nonin 8000 finger-probe tracking (`0` = Good/Normal, `1` = Marginal/Searching, `2` = Poor/Flat/Dislodged).
- **Documented Caveat:** NSRR Reading Center documentation explicitly notes that `OxStatus` can behave conservatively or idiosyncratically and was **not** trusted as an exclusive automated artifact rejection gate during visual clinical scoring.
- **SOMNISENSE Protocol:**
  1. Primary Model C evaluation (`raw_native_1hz_strict`) **does not** overwrite raw `SpO2`/`HR` based on `OxStatus`; only frozen `classify_spo2_reading` / `classify_hr_reading` and unmodified Phase 3B `assess_window_quality` gate inference.
  2. `OxStatus` counts (`0`, `1`, `2`, `other/NaN`) are audited across every recording and cross-tabulated against Phase 3B `VALID` vs `BLOCKED` decisions (`Workstream E`) to test whether `OxStatus == 2` identifies dislodgements missed by heuristic rules or flags legitimate apneas.
  3. An isolated sensitivity branch (`oxstatus_poor2_masked` in [mesa_signal_reader.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_signal_reader.py)) evaluates downstream metrics after excluding windows containing `OxStatus == 2`.
