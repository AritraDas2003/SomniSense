# SOMNISENSE — Phase 3B Provisional Threshold Rationale

**Configuration Source:** `SensorQualityConfig` dataclass in [sensor_quality.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py)  
**Scope Notice:** All parameters below are **provisional engineering defaults** tuned against SOMNISENSE synthetic scenarios (`normal_sleep`, `severe_osa`, `moderate_hypopnea`, `cheyne_stokes_csa`) and `B1`–`B8` corruption fixtures. Because no independent labelled real-world wearable/PSG test set is available in this workspace, **empirical false-rejection rates and clinical sensitivity/specificity are NOT VERIFIED**.

---

## 1. Flatline & Stuck-Sensor Parameters

| Parameter | Value | Physical & Engineering Rationale |
|---|---|---|
| `flatline_min_run_seconds` / `hr_flatline_min_run_seconds` | `45s` (`SpO2`) / `30s` (`HR`) | Allows short benign `SpO2` plateaus while catching sustained freezes within a `60s` window. `HR` exhibits continuous RSA jitter, so a `>= 30s` zero-diff lock is anomalous when `SpO2` varies. |
| `flatline_zero_diff_fraction` / `flatline_max_std` | `0.90` / `0.05` | Requires `>= 90%` zero consecutive differences and near-zero std so quantized `1%` calm `SpO2` transitions (`96 -> 97`) are not treated as frozen. |
| `benign_spo2_min` / `benign_hr_min..max` | `93.0%` / `[48.0, 100.0] BPM` | Distinguishes `B1`-like resting stability (`97/64`) from physiologically implausible zero-variance `B2` (`88/72` hypoxemia) and `B3` (`50/30` extreme bradycardia/hypoxemia). |
| `sibling_active_hr_std` / `sibling_active_spo2_std` | `1.5 BPM` / `0.5%` | Flags `B4` (frozen `SpO2` during active `HR` swings) and `B5` (frozen `HR` during active `SpO2` desaturation) as `DEGRADED_UNCERTAIN` (`PARTIAL_CHANNEL_FAILURE`) while preserving calm resting quantized streams. |

---

## 2. Noise & Motion-Artifact Parameters (First-Difference Domain)

| Parameter | Value | Physical & Engineering Rationale |
|---|---|---|
| `spo2_noise_mad_threshold` / `hr_noise_mad_threshold` | `0.65 %/s` / `3.5 BPM/s` | Uses median absolute first-difference `MAD(|Δx|)` rather than window `std`. Smooth `severe_osa` / `cheyne_stokes_csa` desaturations (`0.25–0.45 %/s`) have low `MAD(|Δx|)` despite large window `std`, whereas continuous 1/f/Gaussian noise (`B6`) inflates sample-to-sample `MAD(|Δx|)`. |
| `spo2_abrupt_jump_threshold` / `hr_abrupt_jump_threshold` | `1.8 %/s` / `8.0 BPM/s` (`>= 15%` fraction) | Captures high-frequency oscillation density (`EXCESSIVE_SIGNAL_NOISE`) without rejecting isolated physiological recovery slopes. |
| `spo2_spike_threshold` / `hr_spike_threshold` | `6.0 %/s` / `25.0 BPM/s` | Flags isolated 1-second motion/probe glitches (`POSSIBLE_MOTION_ARTIFACT` -> `DEGRADED`) without classifying transient spikes as sustained sensor failure. |

---

## 3. Drift & Plateau Parameters

| Parameter | Value | Physical & Engineering Rationale |
|---|---|---|
| `drift_trailing_plateau_seconds` / `drift_trailing_min_shift_spo2` | `15s` / `2.5%` | Detects `B7` (`drift_then_stuck`) transitions where baseline shifts `>= 2.5%` across half-windows and freezes for `>= 15s` at the tail, without rejecting gradual monotonic physiological changes (`97 -> 94.5%`) that retain physiological variation. |
| `drift_abrupt_shift_spo2` / `drift_half_shift_hr` | `6.5%` / `18.0 BPM` | Flags large non-physiological step shifts (`SENSOR_DRIFT_SUSPECTED`) as `DEGRADED_UNCERTAIN`. |
