# SOMNISENSE — Phase 4.1 SQE Successor Version Audit (`phase3b_sqe:1.0.1`)

| Field | Value |
|---|---|
| **Audited Artifact** | [ai-service/app/sensor_quality.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py) |
| **Previous Version (Preserved Config Mode)** | `phase3b_sqe:1.0.0` (`SensorQualityConfig.legacy_v1_0_0()`) |
| **New Successor Version (Default Active)** | `phase3b_sqe:1.0.1` (`QUALITY_ENGINE_VERSION`) |
| **AUD-002 Disposition** | **`FIXED`** *(via versioned successor `1.0.1`)* |
| **Rapid-Resaturation / `sign_reversal_rate` Status** | **`UNRESOLVED`** *(intentionally untouched pending MESA data)* |

---

## 1. Investigation Summary (`AUD-002`)

1. **Original Design Intent vs Code State:** `SensorQualityConfig` (`phase3b_sqe:1.0.0`) declared `joint_extended_freeze_seconds: int = 180` alongside docstring *"B1 (resting constant 97/64 over 60s): not automatically rejected unless extended multi-minute freeze."* However, `_assess_flatline_and_joint_freeze` received `ctx_spo2_stats` and `ctx_hr_stats` without ever evaluating `joint_extended_freeze_seconds`, allowing full 6-minute (`360 s`) simultaneous flatlines (`97/64`) to reach frozen Model C as `TRUSTWORTHY / VALID`.
2. **Physiological & Technical Justification for `180 s` Joint Threshold:** Even in quiet supine rest or deep NREM Stage N3, autonomic baroreflex modulation and respiratory sinus arrhythmia (`RSA`) produce micro-fluctuations in heart rate (`HR`) well within 180 seconds, while pulse oximetry exhibits beat-to-beat plethysmographic rounding steps. Simultaneous identical `<= 1e-6` zero-difference lock across **both** `SpO2` and `HR` for `>= 180` continuous seconds indicates a stuck hardware register, FIFO replay loop, or disconnected bedside repeater — whereas `< 180 s` of quiet resting constancy (e.g., `60 s` `B1` window in Phase 3E replay) stays allowed (`TRUSTWORTHY`).

---

## 2. Successor Design (`phase3b_sqe:1.0.1`) & Strict Separation Constraints

- **Explicit Simultaneous Trailing Check (`_trailing_simultaneous_joint_constant_run`):** Scans backwards from the last co-valid index in `[300..359]` across `[context_start, window_end)`, counting consecutive aligned indices where **both** channels remain finite and constant within `eps = 1e-6` of the trailing frozen value pair. Any missing `NaN` gap or physiological step in either channel immediately terminates the run.
- **Trigger Condition:** Only when the active 60 s window is already jointly flatline (`spo2_flat and hr_flat`) **AND** `cfg.enforce_joint_extended_freeze` is `True` **AND** `joint_trailing_run >= cfg.joint_extended_freeze_seconds` (`180 s`), the engine emits `"CORRUPTED"` (`SENSOR_INTEGRITY_FAILURE / REJECTED`) with reason codes `["SPO2_FLATLINE_SUSPECTED", "HR_FLATLINE_SUSPECTED", "JOINT_SIGNAL_FREEZE", "JOINT_EXTENDED_FREEZE"]`.
- **Zero Contamination of Non-Joint Cases:**
  - Unrelated staggered freezes (`SpO2` flat `[0..199]` while `HR` active, then `HR` flat `[160..359]` while `SpO2` active) never merge into `JOINT_EXTENDED_FREEZE`.
  - Recovery after a historical `200 s` freeze + `20 s` disconnect cleanly evaluates as `TRUSTWORTHY` once `[300..359]` resumes active variability.
  - One frozen channel with an active sibling routes cleanly to `DEGRADED_UNCERTAIN` (`PARTIAL_CHANNEL_FAILURE`).
- **Legacy Preservation (`phase3b_sqe:1.0.0`):** `SensorQualityConfig.legacy_v1_0_0()` explicitly selects `quality_engine_version = "phase3b_sqe:1.0.0"` with `enforce_joint_extended_freeze = False`, preserving 100% compatibility for historical UCDDB/baseline reproduction.
- **Unmodified Noise / Drift / Resaturation Gates:** Zero thresholds in `_detect_channel_noise` or `_detect_channel_drift` were altered (`AUD-001` / `sign_reversal_rate` remains explicitly `UNRESOLVED`).

---

## 3. Verified Deterministic Test Evidence

All SQE checks executed cleanly inside `ai-service/tests/test_sensor_quality_engine.py` (`22/22` `ai-service` tests passed):
- `test_phase3b_sqe_101_extended_freeze_boundaries_recovery_and_v1_0_0_legacy`:
  - `legacy_v1_0_0()` (`360 s` constant `97/64`): `TRUSTWORTHY` (`VALID`, `"phase3b_sqe:1.0.0"`).
  - `1.0.1` (`360 s` constant `97/64`): `SENSOR_INTEGRITY_FAILURE` (`REJECTED`, `"JOINT_EXTENDED_FREEZE"`, `"phase3b_sqe:1.0.1"`).
  - `179 s` simultaneous trailing constant (`[181..359]`): `joint_trailing_constant_seconds = 179`, `TRUSTWORTHY` (`VALID`).
  - `180 s` simultaneous trailing constant (`[180..359]`): `joint_trailing_constant_seconds = 180`, `SENSOR_INTEGRITY_FAILURE` (`"JOINT_EXTENDED_FREEZE"`).
  - Staggered non-simultaneous freezes & single-channel freeze: `DEGRADED_UNCERTAIN` (`PARTIAL_CHANNEL_FAILURE`), zero false `JOINT_EXTENDED_FREEZE`.
  - Post-disconnect recovery after prior `200 s` freeze: `TRUSTWORTHY` (`VALID`).
  - Healthy mild resting quantization (`SpO2 96/97` @ `40s`, `HR 64/65` @ `20s`): `TRUSTWORTHY` (`VALID`).
