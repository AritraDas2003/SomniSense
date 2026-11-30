"""
Dedicated causal Sensor Quality Engine (Phase 3B) for SOMNISENSE.

Evaluates physiological plausibility and signal integrity on 1 Hz causal grids
([context_start, window_end), 360s total with 60s evaluation window) BEFORE
frozen Model C (`phase7_model_c:1.0.0`) inference.

Design invariants:
- Strictly causal: uses only samples in [context_start, window_end).
- Non-destructive: never smooths, forward-fills, or alters original readings.
- Domain-preserving: preserves Phase 3A OUT_OF_MODEL_RANGE and REJECT_* codes.
- Fail-safe: any unexpected failure must block inference, never bypass it.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Tuple

import numpy as np

from .signal_processing import (
    BASELINE_BUFFER_SECONDS,
    CHANNEL_STATUS_MISSING,
    WINDOW_DURATION_SECONDS,
    evaluate_channel_quality,
    evaluate_combined_channel_quality,
)

LEGACY_QUALITY_ENGINE_VERSION = "phase3b_sqe:1.0.0"
QUALITY_ENGINE_VERSION = "phase3b_sqe:1.0.1"


@dataclass(frozen=True)
class SensorQualityConfig:
    """Configurable provisional engineering thresholds for Phase 3B/4.1 signal-quality gating."""

    quality_engine_version: str = QUALITY_ENGINE_VERSION
    enforce_joint_extended_freeze: bool = True

    # Flatline / stuck-sensor parameters
    flatline_diff_eps: float = 1e-6
    flatline_min_run_seconds: int = 45
    hr_flatline_min_run_seconds: int = 30
    flatline_zero_diff_fraction: float = 0.90
    flatline_max_std: float = 0.05
    joint_extended_freeze_seconds: int = 180

    @classmethod
    def legacy_v1_0_0(cls) -> "SensorQualityConfig":
        """Preserves exact Phase 3B (`phase3b_sqe:1.0.0`) behavior for regression parity."""
        return cls(
            quality_engine_version=LEGACY_QUALITY_ENGINE_VERSION,
            enforce_joint_extended_freeze=False,
        )

    # Normal resting bounds for distinguishing B1-like stability from B2/B3 abnormal flatline
    benign_spo2_min: float = 93.0
    benign_hr_min: float = 48.0
    benign_hr_max: float = 100.0
    sibling_active_hr_std: float = 1.5
    sibling_active_spo2_std: float = 0.5

    # Noise / motion-artifact parameters (based on sample-to-sample first differences)
    spo2_noise_mad_threshold: float = 0.65
    spo2_abrupt_jump_threshold: float = 1.8
    spo2_abrupt_jump_fraction_severe: float = 0.15
    spo2_spike_threshold: float = 6.0

    hr_noise_mad_threshold: float = 3.5
    hr_abrupt_jump_threshold: float = 8.0
    hr_abrupt_jump_fraction_severe: float = 0.15
    hr_spike_threshold: float = 25.0

    # Drift / step-shift / drift-then-stuck parameters
    drift_half_shift_spo2: float = 4.5
    drift_abrupt_shift_spo2: float = 6.5
    drift_half_shift_hr: float = 18.0
    drift_trailing_plateau_seconds: int = 15
    drift_trailing_min_shift_spo2: float = 2.5


@dataclass
class SensorQualityAssessment:
    quality_engine_version: str
    overall_status: str  # TRUSTWORTHY | DEGRADED_UNCERTAIN | SENSOR_INTEGRITY_FAILURE | INSUFFICIENT_EVIDENCE
    model_gate_status: str  # VALID | DEGRADED | REJECTED
    model_eligible: bool
    spo2_status: Dict[str, Any]
    hr_status: Dict[str, Any]
    reason_codes: List[str]
    error_message: Optional[str]
    metrics: Dict[str, Any]
    summary: str

    def to_summary_dict(self) -> Dict[str, Any]:
        return {
            "qualityEngineVersion": self.quality_engine_version,
            "overallStatus": self.overall_status,
            "modelGateStatus": self.model_gate_status,
            "modelEligible": self.model_eligible,
            "spo2Status": self.spo2_status.get("quality_state"),
            "hrStatus": self.hr_status.get("quality_state"),
            "reasonCodes": list(self.reason_codes),
            "summary": self.summary,
        }


def _longest_constant_run(valid_vals: np.ndarray, eps: float) -> int:
    if len(valid_vals) == 0:
        return 0
    if len(valid_vals) == 1:
        return 1
    best = 1
    cur = 1
    for i in range(1, len(valid_vals)):
        if abs(float(valid_vals[i]) - float(valid_vals[i - 1])) <= eps:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur = 1
    return best


def _compute_channel_stats(values: np.ndarray, eps: float) -> Dict[str, Any]:
    valid_mask = ~np.isnan(values)
    valid = values[valid_mask]
    n = int(len(valid))
    if n == 0:
        return {
            "valid_count": 0,
            "median": None,
            "std": None,
            "min": None,
            "max": None,
            "mad_diff": 0.0,
            "zero_diff_fraction": 0.0,
            "max_constant_run": 0,
            "max_abs_diff": 0.0,
            "unique_count": 0,
            "diffs": np.array([], dtype=np.float64),
        }

    diffs = np.diff(valid) if n >= 2 else np.array([], dtype=np.float64)
    abs_diffs = np.abs(diffs)
    mad_diff = float(np.median(abs_diffs)) if len(abs_diffs) > 0 else 0.0
    zero_diff_fraction = float(np.mean(abs_diffs <= eps)) if len(abs_diffs) > 0 else 0.0
    max_abs_diff = float(np.max(abs_diffs)) if len(abs_diffs) > 0 else 0.0
    rounded_unique = len(set(np.round(valid, 4).tolist()))

    return {
        "valid_count": n,
        "median": float(np.median(valid)),
        "std": float(np.std(valid)),
        "min": float(np.min(valid)),
        "max": float(np.max(valid)),
        "mad_diff": mad_diff,
        "zero_diff_fraction": zero_diff_fraction,
        "max_constant_run": _longest_constant_run(valid, eps),
        "max_abs_diff": max_abs_diff,
        "unique_count": rounded_unique,
        "diffs": diffs,
    }


def _detect_channel_noise(
    stats: Dict[str, Any],
    mad_threshold: float,
    jump_threshold: float,
    severe_jump_fraction: float,
    spike_threshold: float,
) -> Tuple[str, List[str], Dict[str, Any]]:
    """
    Distinguishes sustained signal noise (EXCESSIVE_SIGNAL_NOISE) and transient spikes
    (POSSIBLE_MOTION_ARTIFACT) from smooth physiological OSA/CSA dynamics.
    """
    diffs = stats["diffs"]
    if len(diffs) < 5:
        return "VALID", [], {"abrupt_jump_fraction": 0.0, "spike_count": 0, "sign_reversal_rate": 0.0}

    abs_diffs = np.abs(diffs)
    abrupt_jump_fraction = float(np.mean(abs_diffs > jump_threshold))
    spike_count = int(np.sum(abs_diffs >= spike_threshold))

    nonzero = diffs[np.abs(diffs) > 1e-6]
    if len(nonzero) >= 4:
        sign_reversals = int(np.sum(np.diff(np.sign(nonzero)) != 0))
        sign_reversal_rate = float(sign_reversals / (len(nonzero) - 1))
    else:
        sign_reversal_rate = 0.0

    metrics = {
        "abrupt_jump_fraction": round(abrupt_jump_fraction, 4),
        "spike_count": spike_count,
        "sign_reversal_rate": round(sign_reversal_rate, 4),
    }

    if stats["mad_diff"] >= mad_threshold or abrupt_jump_fraction >= severe_jump_fraction:
        return "CORRUPTED", ["EXCESSIVE_SIGNAL_NOISE"], metrics
    if spike_count >= 1:
        return "UNCERTAIN", ["POSSIBLE_MOTION_ARTIFACT"], metrics
    return "VALID", [], metrics


def _detect_channel_drift(
    values: np.ndarray,
    stats: Dict[str, Any],
    half_shift_threshold: float,
    abrupt_shift_threshold: float,
    trailing_plateau_seconds: int,
    trailing_min_shift: float,
    eps: float,
) -> Tuple[str, List[str], Dict[str, Any]]:
    """
    Detects drift-then-stuck transitions (B7) and abrupt non-physiological baseline shifts,
    while allowing gradual monotonic physiological changes without stuck plateaus.
    """
    valid = values[~np.isnan(values)]
    if len(valid) < 20:
        return "VALID", [], {"half_shift": 0.0, "trailing_constant_run": 0}

    mid = len(valid) // 2
    first_med = float(np.median(valid[:mid]))
    second_med = float(np.median(valid[mid:]))
    half_shift = abs(second_med - first_med)

    tail = valid[-min(len(valid), trailing_plateau_seconds):]
    trailing_constant = _longest_constant_run(tail, eps)

    metrics = {
        "half_shift": round(half_shift, 4),
        "trailing_constant_run": trailing_constant,
    }

    # Drift followed by stuck plateau (B7 pattern): substantial baseline shift ending in frozen tail
    if trailing_constant >= trailing_plateau_seconds and half_shift >= trailing_min_shift:
        return "CORRUPTED", ["SENSOR_DRIFT_SUSPECTED"], metrics

    # Abrupt large baseline jump with sustained step offset (not smooth OSA recovery)
    if half_shift >= abrupt_shift_threshold and stats["max_abs_diff"] >= half_shift_threshold:
        return "UNCERTAIN", ["SENSOR_DRIFT_SUSPECTED"], metrics

    return "VALID", [], metrics


def _trailing_simultaneous_joint_constant_run(
    spo2_360: np.ndarray,
    hr_360: np.ndarray,
    window_start_idx: int,
    eps: float,
) -> int:
    """
    Computes the contiguous trailing run length (in aligned 1 Hz samples ending inside
    the active window) where BOTH SpO2 and HR remain finite and simultaneously constant
    within `eps`. Any missing sample or change in either channel terminates the run,
    preventing unrelated non-simultaneous freezes or pre-recovery history from merging.
    """
    n = min(len(spo2_360), len(hr_360))
    if n <= window_start_idx:
        return 0

    end_idx = -1
    for i in range(n - 1, window_start_idx - 1, -1):
        s_val = spo2_360[i]
        h_val = hr_360[i]
        if not np.isnan(s_val) and not np.isnan(h_val):
            end_idx = i
            break
    if end_idx < 0:
        return 0

    anchor_s = float(spo2_360[end_idx])
    anchor_h = float(hr_360[end_idx])
    run = 1
    for i in range(end_idx - 1, -1, -1):
        s_val = spo2_360[i]
        h_val = hr_360[i]
        if np.isnan(s_val) or np.isnan(h_val):
            break
        if abs(float(s_val) - anchor_s) <= eps and abs(float(h_val) - anchor_h) <= eps:
            run += 1
        else:
            break
    return run


def _assess_flatline_and_joint_freeze(
    w_spo2_stats: Dict[str, Any],
    w_hr_stats: Dict[str, Any],
    joint_trailing_run: int,
    cfg: SensorQualityConfig,
) -> Tuple[str, List[str]]:
    """
    Evaluates flatline/stuck-sensor conditions jointly across SpO2 and HR:
    - B1 (resting constant 97/64 < 180s): benign stability allowed.
    - Extended simultaneous joint freeze >= joint_extended_freeze_seconds (180s) in phase3b_sqe:1.0.1:
      rejected as SENSOR_INTEGRITY_FAILURE (JOINT_EXTENDED_FREEZE).
    - B2/B3 (abnormal flatline, e.g. SpO2=88% or 50/30): SENSOR_INTEGRITY_FAILURE.
    - B4/B5 (one channel flat while sibling actively varies): DEGRADED_UNCERTAIN.
    """
    spo2_flat = (
        w_spo2_stats["valid_count"] >= cfg.flatline_min_run_seconds
        and w_spo2_stats["max_constant_run"] >= cfg.flatline_min_run_seconds
        and w_spo2_stats["zero_diff_fraction"] >= cfg.flatline_zero_diff_fraction
        and (w_spo2_stats["std"] or 0.0) <= cfg.flatline_max_std
    )
    hr_flat = (
        w_hr_stats["valid_count"] >= cfg.hr_flatline_min_run_seconds
        and w_hr_stats["max_constant_run"] >= cfg.hr_flatline_min_run_seconds
        and w_hr_stats["zero_diff_fraction"] >= cfg.flatline_zero_diff_fraction
        and (w_hr_stats["std"] or 0.0) <= cfg.flatline_max_std
    )

    if not spo2_flat and not hr_flat:
        return "VALID", []

    reasons: List[str] = []
    if spo2_flat:
        reasons.append("SPO2_FLATLINE_SUSPECTED")
    if hr_flat:
        reasons.append("HR_FLATLINE_SUSPECTED")

    spo2_med = w_spo2_stats["median"] if w_spo2_stats["median"] is not None else 0.0
    hr_med = w_hr_stats["median"] if w_hr_stats["median"] is not None else 0.0
    spo2_benign = spo2_med >= cfg.benign_spo2_min
    hr_benign = cfg.benign_hr_min <= hr_med <= cfg.benign_hr_max

    if spo2_flat and hr_flat:
        reasons.append("JOINT_SIGNAL_FREEZE")
        if cfg.enforce_joint_extended_freeze and joint_trailing_run >= cfg.joint_extended_freeze_seconds:
            reasons.append("JOINT_EXTENDED_FREEZE")
            return "CORRUPTED", reasons
        if not spo2_benign or not hr_benign:
            # B2 (88/72) and B3 (50/30): abnormal physiology + zero variability -> integrity failure
            return "CORRUPTED", reasons
        # B1 (<180s or legacy v1.0.0): benign resting values not automatically rejected
        return "VALID", []

    # Single-channel flatline: B4 (flat SpO2, variable HR) or B5 (variable SpO2, flat HR)
    if spo2_flat and not spo2_benign:
        return "CORRUPTED", reasons
    if hr_flat and not hr_benign:
        return "CORRUPTED", reasons

    hr_active = (w_hr_stats["std"] or 0.0) >= cfg.sibling_active_hr_std
    spo2_active = (w_spo2_stats["std"] or 0.0) >= cfg.sibling_active_spo2_std
    if (spo2_flat and hr_active) or (hr_flat and spo2_active):
        reasons.append("PARTIAL_CHANNEL_FAILURE")
        return "UNCERTAIN", reasons

    # Benign quantized resting channel with calm sibling (e.g., 97% SpO2 + calm 60-61 BPM RSA)
    return "VALID", []


def assess_window_quality(
    spo2_360: np.ndarray,
    hr_360: np.ndarray,
    spo2_statuses_360: Optional[Iterable[str]] = None,
    hr_statuses_360: Optional[Iterable[str]] = None,
    config: Optional[SensorQualityConfig] = None,
) -> SensorQualityAssessment:
    """
    Runs the complete Phase 3B causal signal-quality assessment on a 360s context
    (evaluating the final 60s window while referencing the prior 300s causally).
    """
    cfg = config or SensorQualityConfig()
    w_spo2 = spo2_360[BASELINE_BUFFER_SECONDS:]
    w_hr = hr_360[BASELINE_BUFFER_SECONDS:]

    s_statuses = list(spo2_statuses_360) if spo2_statuses_360 is not None else None
    h_statuses = list(hr_statuses_360) if hr_statuses_360 is not None else None
    w_s_stat = s_statuses[BASELINE_BUFFER_SECONDS:] if s_statuses is not None else None
    w_h_stat = h_statuses[BASELINE_BUFFER_SECONDS:] if h_statuses is not None else None

    # 1. Phase 3A coverage, gap, out-of-model, and invalid-input gates
    spo2_q = evaluate_channel_quality(w_spo2, expected_samples=WINDOW_DURATION_SECONDS, bucket_statuses=w_s_stat)
    hr_q = evaluate_channel_quality(w_hr, expected_samples=WINDOW_DURATION_SECONDS, bucket_statuses=w_h_stat)
    comb_q = evaluate_combined_channel_quality(spo2_q, hr_q)

    w_spo2_stats = _compute_channel_stats(w_spo2, cfg.flatline_diff_eps)
    w_hr_stats = _compute_channel_stats(w_hr, cfg.flatline_diff_eps)
    ctx_spo2_stats = _compute_channel_stats(spo2_360, cfg.flatline_diff_eps)
    ctx_hr_stats = _compute_channel_stats(hr_360, cfg.flatline_diff_eps)

    # Check stale data: readings present in [0, 300) context but empty in [300, 360)
    stale_reasons: List[str] = []
    if spo2_q["quality_state"] == "EMPTY" and ctx_spo2_stats["valid_count"] > 0:
        stale_reasons.append("STALE_SENSOR_DATA")
    if hr_q["quality_state"] == "EMPTY" and ctx_hr_stats["valid_count"] > 0 and "STALE_SENSOR_DATA" not in stale_reasons:
        stale_reasons.append("STALE_SENSOR_DATA")

    if comb_q["combined_quality_state"] != "VALID":
        base_reasons = [r for r in comb_q["rejection_reason_combined"].split(";") if r]
        for sr in stale_reasons:
            if sr not in base_reasons:
                base_reasons.append(sr)
        if comb_q["combined_quality_state"] == "DEGRADED":
            overall = "DEGRADED_UNCERTAIN"
            gate = "DEGRADED"
        elif spo2_q["quality_state"] in ("OUT_OF_MODEL_RANGE", "INVALID_INPUT") or hr_q["quality_state"] in (
            "OUT_OF_MODEL_RANGE",
            "INVALID_INPUT",
        ):
            overall = "SENSOR_INTEGRITY_FAILURE"
            gate = "REJECTED"
        else:
            overall = "INSUFFICIENT_EVIDENCE"
            gate = "REJECTED"

        return SensorQualityAssessment(
            quality_engine_version=cfg.quality_engine_version,
            overall_status=overall,
            model_gate_status=gate,
            model_eligible=False,
            spo2_status=spo2_q,
            hr_status=hr_q,
            reason_codes=base_reasons,
            error_message=comb_q["rejection_reason_combined"],
            metrics={
                "spo2": {k: v for k, v in w_spo2_stats.items() if k != "diffs"},
                "hr": {k: v for k, v in w_hr_stats.items() if k != "diffs"},
            },
            summary=f"Window gated by coverage/domain policy ({overall}): {comb_q['rejection_reason_combined']}",
        )

    # 2. Signal-integrity checks (noise, drift, flatline)
    spo2_noise_state, spo2_noise_reasons, spo2_noise_m = _detect_channel_noise(
        w_spo2_stats,
        cfg.spo2_noise_mad_threshold,
        cfg.spo2_abrupt_jump_threshold,
        cfg.spo2_abrupt_jump_fraction_severe,
        cfg.spo2_spike_threshold,
    )
    hr_noise_state, hr_noise_reasons, hr_noise_m = _detect_channel_noise(
        w_hr_stats,
        cfg.hr_noise_mad_threshold,
        cfg.hr_abrupt_jump_threshold,
        cfg.hr_abrupt_jump_fraction_severe,
        cfg.hr_spike_threshold,
    )

    spo2_drift_state, spo2_drift_reasons, spo2_drift_m = _detect_channel_drift(
        w_spo2,
        w_spo2_stats,
        cfg.drift_half_shift_spo2,
        cfg.drift_abrupt_shift_spo2,
        cfg.drift_trailing_plateau_seconds,
        cfg.drift_trailing_min_shift_spo2,
        cfg.flatline_diff_eps,
    )
    hr_drift_state, hr_drift_reasons, hr_drift_m = _detect_channel_drift(
        w_hr,
        w_hr_stats,
        cfg.drift_half_shift_hr,
        cfg.drift_half_shift_hr * 1.5,
        cfg.drift_trailing_plateau_seconds,
        cfg.drift_half_shift_hr * 0.5,
        cfg.flatline_diff_eps,
    )

    joint_trailing_run = _trailing_simultaneous_joint_constant_run(
        spo2_360, hr_360, BASELINE_BUFFER_SECONDS, cfg.flatline_diff_eps
    )
    flat_state, flat_reasons = _assess_flatline_and_joint_freeze(
        w_spo2_stats, w_hr_stats, joint_trailing_run, cfg
    )

    all_reasons: List[str] = []
    for code in spo2_noise_reasons + hr_noise_reasons + spo2_drift_reasons + hr_drift_reasons + flat_reasons:
        if code not in all_reasons:
            all_reasons.append(code)

    states = [spo2_noise_state, hr_noise_state, spo2_drift_state, hr_drift_state, flat_state]
    if "CORRUPTED" in states:
        overall = "SENSOR_INTEGRITY_FAILURE"
        gate = "REJECTED"
        eligible = False
        err_msg = ";".join(all_reasons)
        summary = f"Sensor-integrity failure detected: {err_msg}"
    elif "UNCERTAIN" in states:
        overall = "DEGRADED_UNCERTAIN"
        gate = "DEGRADED"
        eligible = False
        err_msg = ";".join(all_reasons)
        summary = f"Signal quality uncertain/degraded (review-required): {err_msg}"
    else:
        overall = "TRUSTWORTHY"
        gate = "VALID"
        eligible = True
        err_msg = None
        summary = "Both SpO2 and HR channels passed Phase 3B integrity checks"

    metrics = {
        "spo2": {**{k: v for k, v in w_spo2_stats.items() if k != "diffs"}, **spo2_noise_m, **spo2_drift_m},
        "hr": {**{k: v for k, v in w_hr_stats.items() if k != "diffs"}, **hr_noise_m, **hr_drift_m},
        "joint_trailing_constant_seconds": joint_trailing_run,
    }

    return SensorQualityAssessment(
        quality_engine_version=cfg.quality_engine_version,
        overall_status=overall,
        model_gate_status=gate,
        model_eligible=eligible,
        spo2_status=spo2_q,
        hr_status=hr_q,
        reason_codes=all_reasons,
        error_message=err_msg,
        metrics=metrics,
        summary=summary,
    )
