# SOMNISENSE — Phase 4 Sensor Quality Engine (`phase3b_sqe:1.0.0`) Audit

| Audit Field | Verified Value |
|---|---|
| **Audited Module** | [sensor_quality.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py) (`450` lines) |
| **Version Identifier** | `phase3b_sqe:1.0.0` (`QUALITY_ENGINE_VERSION`) |
| **Gate Integration** | Invoked inside `ModelCEngine.evaluate_window` ([model_engine.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/model_engine.py#L138-L180)) strictly before `predict_observation` |
| **Overall SQE Verdict** | **`MITIGATED FOR SYNTHETIC ANOMALIES — CRITICAL RAPID-RESATURATION COLLISION UNRESOLVED`** |

---

## 1. SQE Architecture & Four-Status State Machine

`assess_window_quality(spo2_360, hr_360, ...)` operates causally across the `[0, 360)` 1 Hz context while gating the final `60s` `[300, 360)` window and inspecting `[0, 300)` only for `STALE_SENSOR_DATA` context statistics. Any `CORRUPTED` or `UNCERTAIN` outcome sets `model_eligible = False` and blocks frozen Model C `predict_proba` unconditionally (`VALID`-only policy). Any unexpected exception in `ModelCEngine.evaluate_window` (`lines 145-161`) fails safe with `REJECTED` / `QUALITY_ENGINE_INTERNAL_ERROR`.

| `overall_status` | `model_gate_status` | `model_eligible` | Trigger Condition |
|---|---|:-:|---|
| `TRUSTWORTHY` | `VALID` | `True` | Passes Stage 1 Phase 3A coverage/domain bounds AND all Stage 2 integrity heuristics |
| `DEGRADED_UNCERTAIN` | `DEGRADED` | `False` | Channel `PARTIAL_VALID` (`50%–<80%` valid or gap `6–15s`), single-sample spike (`POSSIBLE_MOTION_ARTIFACT`), abrupt step shift (`>=6.5%`), or discordant single-channel freeze (`PARTIAL_CHANNEL_FAILURE`) |
| `SENSOR_INTEGRITY_FAILURE` | `REJECTED` | `False` | `OUT_OF_MODEL_RANGE`, `INVALID_INPUT`, `EXCESSIVE_SIGNAL_NOISE`, drift-then-stuck plateau, abnormal median joint freeze (`B2/B3`), or abnormal single-channel flatline |
| `INSUFFICIENT_EVIDENCE` | `REJECTED` | `False` | `EMPTY`, `STALE_SENSOR_DATA`, `GAP_DOMINATED` (`>15s`), or `INSUFFICIENT` (`<50%` coverage) |

---

## 2. Complete Verified Threshold Inventory (`SensorQualityConfig`)

| Parameter (`sensor_quality.py:34-69`) | Value | Applied In | Audit Finding |
|---|---:|---|---|
| `flatline_diff_eps` | `1e-6` | `_compute_channel_stats`, `_detect_channel_drift` | Active |
| `flatline_min_run_seconds` | `45` s | `_assess_flatline_and_joint_freeze` (SpO2) | Active (`>= 45s` of 60s window) |
| `hr_flatline_min_run_seconds` | `30` s | `_assess_flatline_and_joint_freeze` (HR) | Active (`>= 30s` of 60s window) |
| `flatline_zero_diff_fraction` | `0.90` | `_assess_flatline_and_joint_freeze` | Active |
| `flatline_max_std` | `0.05` | `_assess_flatline_and_joint_freeze` | Active |
| **`joint_extended_freeze_seconds`** | **`180` s** | **DEAD / UNUSED** | **Critical code gap (`AUD-002`):** Declared at `line 43`, never checked in `_assess_flatline_and_joint_freeze` despite `ctx_spo2_stats`/`ctx_hr_stats` being passed |
| `benign_spo2_min` | `93.0` % | `_assess_flatline_and_joint_freeze` | Constant SpO2 >= 93% + HR `[48, 100]` escapes joint freeze |
| `benign_hr_min` / `benign_hr_max` | `48.0` / `100.0` bpm | `_assess_flatline_and_joint_freeze` | Joint freeze bounds |
| `sibling_active_hr_std` / `sibling_active_spo2_std` | `1.5` / `0.5` | `_assess_flatline_and_joint_freeze` | Single-channel freeze vs calm quantized sibling threshold |
| `spo2_noise_mad_threshold` | `0.65` %/s | `_detect_channel_noise` | Active (`CORRUPTED`) |
| `spo2_abrupt_jump_threshold` | `1.8` %/s | `_detect_channel_noise` | Active -> contributes to `abrupt_jump_fraction` |
| `spo2_abrupt_jump_fraction_severe` | `0.15` (`>=9` diffs) | `_detect_channel_noise` | Active (`CORRUPTED`) — triggers `EXCESSIVE_SIGNAL_NOISE` even when `mad_diff` is calm |
| `spo2_spike_threshold` | `6.0` %/s | `_detect_channel_noise` | Active (`UNCERTAIN`) — `POSSIBLE_MOTION_ARTIFACT` |
| `hr_noise_mad_threshold` | `3.5` bpm/s | `_detect_channel_noise` | Rejects `6.14%` calm NREM raw beat-to-beat ECG HR (`UCDDB B3`) |
| `hr_abrupt_jump_threshold` | `8.0` bpm/s | `_detect_channel_noise` | Active |
| `hr_abrupt_jump_fraction_severe` | `0.15` | `_detect_channel_noise` | Active |
| `hr_spike_threshold` | `25.0` bpm/s | `_detect_channel_noise` | Active (`UNCERTAIN`) |
| `drift_half_shift_spo2` | `4.5` % | Unused parameter in `_detect_channel_drift`! | **Unused arg (`line 197`):** accepted by `_detect_channel_drift` yet only `abrupt_shift_threshold` (`6.5`) and `trailing_min_shift` (`2.5`) are compared inside function body (`lines 225, 229`) |
| `drift_abrupt_shift_spo2` | `6.5` % | `_detect_channel_drift` (`line 229`) | **Causes apnea recovery false uncertainty (`AUD-001`)** |
| `drift_trailing_plateau_seconds` / `min_shift` | `15` s / `2.5` % | `_detect_channel_drift` (`line 225`) | Active (`B7` drift-then-stuck) |

---

## 3. Channel Integrity Rule Audit

### 3.1 Flatline, Recovery & Partial-Channel Rules (`lines 235-296`)
- **`B1` Benign Constancy Paradox (`AUD-002`):** When both `SpO2` and `HR` are flatline (`>=45s` SpO2 / `>=30s` HR, `zero_diff_fraction >= 0.90`, `std <= 0.05`) and medians lie inside `SpO2 >= 93%`, `HR in [48, 100]`, lines `280-281` return `"VALID", []` without checking `cfg.joint_extended_freeze_seconds = 180` on `ctx_spo2_stats`/`ctx_hr_stats`. Furthermore, `test_sensor_quality_engine.py:114-121` explicitly asserts that full-`360s` constant `97/64` passes as `COMPLETED / TRUSTWORTHY`. Thus a true 6-minute frozen sensor stuck at `97/64` goes completely undetected!
- **Calm Sibling Escape:** When `SpO2` is flat at `95%` while `HR` has gentle sinus arrhythmia (`std = 1.2 < 1.5`), lines `295-296` return `"VALID"`.
- **`B2`, `B3`, `B4`, `B5` & Stale Recovery:** Abnormal flatlines (`88/72`, `50/30`), discordant single-channel freezes (`B4/B5`), `STALE_SENSOR_DATA` (`0` readings in `[300, 360)` after `[0, 300)`), and post-dropout recovery cleanly enforce Stage 1 coverage/flatline checks.

### 3.2 Critical Investigation: Rapid Post-Apnea Resaturation Collision (`AUD-001`)

Independent code + UCDDB audit confirms the exact mechanism causing **`7.95%` (`948 / 11,918`)** of true positive respiratory-event windows in UCDDB — escalating to **`34.13%` (`APNEA-M`)** and **`41.40%` (`UCDDB-025` sleep)** — to be blocked prior to Model C:

1. **Dead `sign_reversal_rate` Metric (`lines 174-191`):** `_detect_channel_noise` explicitly computes `sign_reversal_rate = sign_reversals / (len(nonzero) - 1)` (`lines 174-179`) to distinguish chaotic bidirectional oscillation from smooth monotonic transitions, stores it in `metrics`, and **never references `sign_reversal_rate` in any conditional branch (`lines 187-191`)**!
2. **Three Simultaneous Resaturation Tripwires:** During deep obstructive/mixed apnea termination, arterial oxygen saturation routinely plunges to `~75%` and then recovers smoothly and monotonically by `+1.8` to `+9.9%/s` toward `~97%`:
   - `line 187`: `abrupt_jump_fraction >= 0.15` (`>= 9` seconds with `|dSpO2| > 1.8%/s`) triggers **`EXCESSIVE_SIGNAL_NOISE`** (`CORRUPTED -> SENSOR_INTEGRITY_FAILURE`) even when `mad_diff` is ultra-low (`0.09–0.30%/s`, confirmed directly inside `UCDDB-025` `[560,620)` and `UCDDB-003` `[9240,9300)`).
   - `line 189`: A single fast pulse-oximeter resaturation step `|dSpO2| >= 6.0%/s` (`spike_count >= 1`) triggers **`POSSIBLE_MOTION_ARTIFACT`** (`UNCERTAIN -> DEGRADED_UNCERTAIN`).
   - `line 229`: `half_shift >= 6.5` AND `max_abs_diff >= 6.5` (sustained nadir in half 1 vs recovered plateau in half 2 + steep resaturation) triggers **`SENSOR_DRIFT_SUSPECTED`** (`UNCERTAIN -> DEGRADED_UNCERTAIN`).
3. **Directionality Absent:** No morphology check verifies recovery toward pre-window `baseline`, asymmetric bidirectional oscillation vs monotonic climb, or `sign_reversal_rate`.
4. **Resolution Status:** **`UNRESOLVED`** — left untouched per Phase 3B freeze; requires external `1 Hz` Nonin MESA PSG evaluation before calibrating noise/recovery separation thresholds.

---

## 4. Separation of Software vs Clinical Evidence Tiers

| Validation Tier | What Has Actually Been Demonstrated | What Cannot Be Claimed |
|---|---|---|
| **Tier 1: Synthetic Test Fixtures (`ai-service/tests`, `B1–B8`)** | Verified `20/20` tests passing in Phase 4 (`B1` passes, `B2–B8` gated, S2 synthetic profiles pass, fail-safe on exception, `<13ms` latency) | Does **not** prove threshold optimality on human motion artifacts or diverse pulse oximeters |
| **Tier 2: Open Exploratory PSG (`UCDDB v1.0.0`, `N=25`, `8 Hz->1 Hz`)** | Calm NREM Pulse acceptance `99.99%` (`10,985/10,986`), `Stage 3–4` `100.0%` (`2,749/2,749`), probe-off dropouts caught (`UCDDB-012`/`028`), severe resaturation false-rejection bug uncovered (`7.95%`), ECG-HR `6.14%` calm NREM failure | Does **not** verify clinical SQE sensitivity/specificity against labeled finger-sensor artifact truth or `1 Hz` Nonin oximeters |
| **Tier 3: Confirmatory `1 Hz` Nonin PSG (`MESA Sleep`)** | **Not yet executed** (`MESA_ACCESS_NOT_GRANTED`) | Zero MESA `OxStatus` vs SQE concordance evidence yet |
| **Tier 4: Live Physical BLE Oximeter Hardware** | **Not tested** (`0` physical sensors connected) | Real Bluetooth packet jitter, probe dislodgement transients, and motion-artifact ROC curves remain unverified |

---

## 5. Prioritised SQE Improvements

1. **`P1` (Code Integrity / Dead Config):** Either enforce `joint_extended_freeze_seconds = 180` (`ctx_spo2_stats["max_constant_run"] >= 180 and ctx_hr_stats["max_constant_run"] >= 180`) explicitly inside `_assess_flatline_and_joint_freeze` (updating `test_b1` to test `<180s` vs `>=180s`) OR remove the dead threshold rather than leaving misleading config; similarly clean unused `half_shift_threshold` in `_detect_channel_drift`.
2. **`P2 / P3` (Requires Labelled PSG Evidence — Wait for MESA):** Couple `abrupt_jump_fraction` and single-step spike/shift gates with `sign_reversal_rate` (bidirectional oscillation test) and recovery morphology (nadir returning toward `300s` rolling baseline without plateau-lock) so genuine apnea resaturations reach Model C instead of stalling `34%` of severe mixed apneas.
3. **`P3` (Hardware / Multi-Modal):** Calibrate `hr_noise_mad_threshold` (`3.5` vs `~6.0+`) separately if ECG-derived HR is ever introduced outside pulse oximetry.
