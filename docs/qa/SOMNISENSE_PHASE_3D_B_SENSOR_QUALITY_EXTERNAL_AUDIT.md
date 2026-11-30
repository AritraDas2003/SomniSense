# SOMNISENSE — Phase 3D-B Phase 3B Sensor Quality External Audit Report

> **CRITICAL SCIENTIFIC NOTICE: `EXPLORATORY UCDDB PHASE 3B SQE AUDIT — PROVISIONAL THRESHOLDS UNCHANGED`**  
> UCDDB is a reference PSG dataset rather than a wearable sensor-fault ground-truth benchmark. Rejection rates below reveal interactions between `phase3b_sqe:1.0.0` heuristics and real human physiology, distinguishing calm physiology, genuine signal dropouts, and severe respiratory events.

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-B-SQE-EXTERNAL-AUDIT |
| **Date** | 2026-11-28 |
| **SQE Engine Audited** | `phase3b_sqe:1.0.0` ([sensor_quality.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py), unchanged) |
| **Evidence File** | [ucddb_sqe_window_summary.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_sqe_window_summary.json) |

---

## 1. Aggregate Quality Gating Breakdown (`block_mean_clamp`)

| Cohort Slice | Total Windows | `TRUSTWORTHY` (`VALID`) | `DEGRADED_UNCERTAIN` | `SENSOR_INTEGRITY_FAILURE` | `INSUFFICIENT_EVIDENCE` |
|---|---:|---:|---:|---:|---:|
| **All Recording Windows (`25` nights)** | `62,276` | `60,121` (**96.54%**) | `1,040` (`1.67%`) | `281` (`0.45%`) | `834` (`1.34%`) |
| **`FULL_SLEEP` Windows** | `44,065` | `43,030` (**97.65%**) | `628` (`1.43%`) | `192` (`0.44%`) | `215` (`0.49%`) |
| **`WAKE_ONLY` Windows** | `10,659` | `10,044` (`94.23%`) | `106` (`0.99%`) | `42` (`0.39%`) | `467` (`4.38%`) |
| **`MIXED_SLEEP_WAKE` Windows** | `7,453` | `6,949` (`93.24%`) | `306` (`4.11%`) | `47` (`0.63%`) | `151` (`2.03%`) |
| **`Calm NREM Candidates` (`0` A+H, `0` PB/POSS, `SpO2>=93%`)** | **`10,986`** | **`10,985` (`99.99%`)** | **`1` (`0.01%`)** | **`0` (`0.00%`)** | **`0` (`0.00%`)** |
| **`Calm Stage 3–4 Deep Sleep Subset`** | **`2,749`** | **`2,749` (`100.00%`)** | **`0` (`0.00%`)** | **`0` (`0.00%`)** | **`0` (`0.00%`)** |
| **`True Positive A+H Event Windows` (`Target B`)** | **`11,918`** | **`10,970` (`92.05%`)** | **`599` (`5.03%`)** | **`178` (`1.49%`)** | **`171` (`1.43%`)** |

---

## 2. Calm NREM False-Rejection Analysis

1. **Primary `B1` (`block_mean_clamp`) & `B2` (`decimate`):** Only **`1 / 10,986` (`0.01%`)** calm NREM windows was flagged (`DEGRADED_UNCERTAIN: POSSIBLE_MOTION_ARTIFACT`, `w_hr_std = 4.58 BPM`), and **`0 / 10,986` triggered `SPO2_FLATLINE_SUSPECTED`, `HR_FLATLINE_SUSPECTED`, or `JOINT_SIGNAL_FREEZE`**. On deep slow-wave sleep (`Stage 3–4`, `2,749` windows), **100.00% (`2,749 / 2,749`) passed as `TRUSTWORTHY`**. Under `decimate_first_clamp`, `10,997 / 11,000` (`99.97%`) passed.
2. **Comparison Against Branch 3 (`ecg_hr_sensitivity`, raw beat-to-beat HR):** Across `10,901` calm NREM candidates, acceptance fell to **`92.97%` (`10,135 / 10,901`)** — **`6.14%` (`669` windows) were rejected as `EXCESSIVE_SIGNAL_NOISE`** and `0.89%` (`97`) as `POSSIBLE_MOTION_ARTIFACT` (`rejected hr_std median = 5.24 BPM` vs `accepted = 2.22 BPM`). Across all `62,276` ECG-HR windows, rejection reached `16.14%` (`6.96% EXCESSIVE_SIGNAL_NOISE`, `6.21% DEGRADED`, `2.97% INSUFFICIENT`). **Cause:** Phase 3B's `hr_noise_mad_threshold=3.5` and `hr_abrupt_jump_threshold=8.0 BPM/s` tolerate smoothed oximeter HR, but flag beat-to-beat R-R variability/respiratory sinus arrhythmia shifts.

---

## 3. Critical Finding: Steep Physiological Resaturations Flagged Inside Severe Apneas

Unlike calm sleep (`99.99%` trustworthy), **`7.95%` (`948 / 11,918`) of true positive respiratory-event windows were rejected or degraded**, concentrated disproportionately in severe mixed and central apneas:

| Event Type Subset | Windows | `TRUSTWORTHY` | `DEGRADED_UNCERTAIN` | `SENSOR_INTEGRITY_FAILURE` | `INSUFFICIENT_EVIDENCE` | Total Blocked (`1 - VALID`) | Top Non-Coverage Reasons |
|---|---:|---:|---:|---:|---:|---:|---|
| **`HYP-C`** | `4,699` | `97.40%` | `2.09%` | `0.13%` | `0.38%` | `2.60%` | `SENSOR_DRIFT_SUSPECTED` (`69`), `POSSIBLE_MOTION_ARTIFACT` (`65`) |
| **`HYP-O`** | `6,264` | `92.08%` | `4.12%` | `1.76%` | `2.04%` | `7.92%` | `POSSIBLE_MOTION_ARTIFACT` (`201`), `SENSOR_DRIFT_SUSPECTED` (`187`), `EXCESSIVE_SIGNAL_NOISE` (`110`) |
| **`APNEA-O`** | `1,026` | `89.67%` | `6.14%` | `2.63%` | `1.56%` | `10.33%` | `SENSOR_DRIFT_SUSPECTED` (`48`), `POSSIBLE_MOTION_ARTIFACT` (`41`), `EXCESSIVE_SIGNAL_NOISE` (`27`) |
| **`APNEA-C`** | `1,314` | `85.01%` | `12.63%` | `1.60%` | `0.76%` | **`14.99%`** | `SENSOR_DRIFT_SUSPECTED` (`122`), `POSSIBLE_MOTION_ARTIFACT` (`116`), `EXCESSIVE_SIGNAL_NOISE` (`21`) |
| **`HYP-M`** | `665` | `72.78%` | `20.15%` | `5.71%` | `1.35%` | **`27.22%`** | `SENSOR_DRIFT_SUSPECTED` (`106`), `POSSIBLE_MOTION_ARTIFACT` (`100`), `EXCESSIVE_SIGNAL_NOISE` (`38`) |
| **`APNEA-M`** | `712` | `65.87%` | `25.56%` | `7.16%` | `1.40%` | **`34.13%`** | `SENSOR_DRIFT_SUSPECTED` (`153`), `POSSIBLE_MOTION_ARTIFACT` (`135`), `EXCESSIVE_SIGNAL_NOISE` (`51`) |

### Direct Waveform Verification (`UCDDB-025` & `UCDDB-003`)

Four subjects accounted for almost all full-sleep rejections (`UCDDB-025`: `539/1,302` (`41.4%`), `UCDDB-003`: `138/2,067` (`6.7%`), `UCDDB-012`: `140/2,000` (`7.0%`, genuine probe-off dropouts `SPO2:REJECT_EMPTY`), `UCDDB-028`: `98/1,109` (`8.8%`, probe-off dropouts)). Inspecting raw `.rec` waveforms inside `UCDDB-025` and `UCDDB-003` proved **distinct physical mechanisms**:
- **True Missing/Probe-Off Signal Dropouts (`UCDDB-012`, `UCDDB-028`):** `SPO2:REJECT_EMPTY`, `HR:REJECT_EMPTY`, `STALE_SENSOR_DATA`, `REJECT_GAP_DOMINATED_*` correctly identified real 0-value finger-probe losses.
- **Physiological Event-Associated Resaturations (`UCDDB-025` `w=[440,500)`, `[560,620)`; `UCDDB-003` `w=[9240,9300)`):**
  - `UCDDB-025` `[440,500)` (`41 s` event overlap): `spo2 = [76.03%, 95.77%]`, `mad|dSpO2| = 0.30%/s`, `max|dSpO2| = 9.97%/s` -> flagged as `POSSIBLE_MOTION_ARTIFACT;SENSOR_DRIFT_SUSPECTED`.
  - `UCDDB-025` `[560,620)` (`38 s` event overlap): `spo2 = [78.76%, 97.77%]`, `mad|dSpO2| = 0.13%/s`, `max|dSpO2| = 5.69%/s` -> rejected as `EXCESSIVE_SIGNAL_NOISE;SENSOR_DRIFT_SUSPECTED`.
  - `UCDDB-003` `[9240,9300)` (`18 s` event overlap): `spo2 = [78.80%, 91.84%]`, `mad|dSpO2| = 0.09%/s`, `max|dSpO2| = 5.29%/s` -> rejected as `EXCESSIVE_SIGNAL_NOISE`.

**Root Cause in `sensor_quality.py`:** `EXCESSIVE_SIGNAL_NOISE` triggers whenever **`abrupt_jump_fraction (>=1.8%/s) >= 0.15`** *regardless* of `mad_diff` (`0.09–0.30%/s`) and *without* requiring oscillatory sign reversals (`sign_reversal_rate`), while `POSSIBLE_MOTION_ARTIFACT` (`>= 6.0%/s`) and `SENSOR_DRIFT_SUSPECTED` (`half_shift >= 6.5%`) flag smooth, monotonic post-apnea resaturation climbs from `75% -> 97%`. Future threshold tuning (after confirmatory MESA inspection, NOT now in Phase 3D-B) should couple `abrupt_jump_fraction` with high `sign_reversal_rate` / low monotonic trend consistency so true 1/f noise is rejected without starving severe apnea recovery alerts.
