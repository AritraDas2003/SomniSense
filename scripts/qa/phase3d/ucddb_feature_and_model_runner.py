"""
Feature extraction, Phase 3B Sensor Quality Engine execution, and exploratory frozen Model C inference
across UCDDB preprocessed 1 Hz branches. Strictly uses unmodified `sensor_quality.py`,
`signal_processing.py`, and frozen `inference.py`.
"""

from __future__ import annotations

import collections
import math
from typing import Any, Dict, List, Tuple

import numpy as np

from app.sensor_quality import QUALITY_ENGINE_VERSION, SensorQualityConfig, assess_window_quality
from app.signal_processing import (
    APPROVED_16_PREDICTORS,
    BASELINE_BUFFER_SECONDS,
    CAUSAL_CONTEXT_SECONDS,
    CHANNEL_STATUS_MISSING,
    WINDOW_DURATION_SECONDS,
    extract_16_features,
)

from .ucddb_signal_preprocessor import PreprocessedStreamBranch
from .ucddb_window_builder import WindowLabelRecord


def _fast_exact_rolling_baseline_slice(spo2_360: np.ndarray) -> np.ndarray:
    """
    Produces exact bit-for-bit identical values on indices [300..359] as calling
    StreamingRollingBaseline(300, 90.0, 240, 5, 60).update(...) across all 360 seconds,
    skipping percentile computation during [0..299] where values are discarded by extract_16_features.
    """
    out = np.full(CAUSAL_CONTEXT_SECONDS, np.nan, dtype=np.float64)
    buf: collections.deque[float] = collections.deque(maxlen=BASELINE_BUFFER_SECONDS)
    streak = 0
    gap = 0
    in_warmup = True

    for t in range(CAUSAL_CONTEXT_SECONDS):
        val = spo2_360[t]
        is_valid = not math.isnan(float(val))
        buf.append(float(val) if is_valid else math.nan)
        if is_valid:
            gap = 0
            streak += 1
            if in_warmup and streak >= 60:
                in_warmup = False
        else:
            gap += 1
            streak = 0
            if gap > 5:
                in_warmup = True

        if t < BASELINE_BUFFER_SECONDS or in_warmup or not is_valid:
            continue
        valid_in_buf = [v for v in buf if not math.isnan(v)]
        if len(valid_in_buf) >= 240:
            out[t] = float(np.percentile(valid_in_buf, 90.0))
    return out


def evaluate_subject_branch(
    subject_pseudo_id: str,
    branch: PreprocessedStreamBranch,
    window_labels: List[WindowLabelRecord],
    model_inference: Any,
    sq_config: SensorQualityConfig | None = None,
    collect_features_and_audit: bool = True,
) -> Dict[str, Any]:
    """Evaluates every 60s/10s window of a single subject under a preprocessed 1 Hz branch."""
    cfg = sq_config or SensorQualityConfig()
    s_arr = branch.spo2_1hz
    h_arr = branch.hr_1hz
    s_stat = branch.spo2_statuses
    h_stat = branch.hr_statuses

    rows: List[Dict[str, Any]] = []
    n_tot = len(s_arr)

    for wl in window_labels:
        end_sec = wl.end_sec
        if end_sec > n_tot:
            break
        ctx_start = end_sec - CAUSAL_CONTEXT_SECONDS
        if ctx_start >= 0:
            spo2_360 = s_arr[ctx_start:end_sec]
            hr_360 = h_arr[ctx_start:end_sec]
            ss_360 = s_stat[ctx_start:end_sec]
            hs_360 = h_stat[ctx_start:end_sec]
        else:
            pad = -ctx_start
            spo2_360 = np.concatenate([np.full(pad, np.nan, dtype=np.float64), s_arr[0:end_sec]])
            hr_360 = np.concatenate([np.full(pad, np.nan, dtype=np.float64), h_arr[0:end_sec]])
            ss_360 = [CHANNEL_STATUS_MISSING] * pad + s_stat[0:end_sec]
            hs_360 = [CHANNEL_STATUS_MISSING] * pad + h_stat[0:end_sec]

        assessment = assess_window_quality(
            spo2_360=spo2_360,
            hr_360=hr_360,
            spo2_statuses_360=ss_360,
            hr_statuses_360=hs_360,
            config=cfg,
        )

        w_spo2 = spo2_360[BASELINE_BUFFER_SECONDS:]
        w_hr = hr_360[BASELINE_BUFFER_SECONDS:]
        valid_w_spo2 = w_spo2[~np.isnan(w_spo2)]
        valid_w_hr = w_hr[~np.isnan(w_hr)]
        w_spo2_mean = float(np.mean(valid_w_spo2)) if len(valid_w_spo2) > 0 else np.nan
        w_hr_mean = float(np.mean(valid_w_hr)) if len(valid_w_hr) > 0 else np.nan
        w_hr_std = float(np.std(valid_w_hr, ddof=1)) if len(valid_w_hr) >= 2 else np.nan

        prob = np.nan
        pred = None
        feats: Dict[str, float] = {}

        if assessment.model_eligible and assessment.model_gate_status == "VALID":
            base_360 = _fast_exact_rolling_baseline_slice(spo2_360)
            w_times = np.arange(wl.start_sec, wl.end_sec, dtype=np.float64)
            feats = extract_16_features(
                spo2_window=w_spo2,
                hr_window=w_hr,
                baseline_window=base_360[BASELINE_BUFFER_SECONDS:],
                timestamps_window=w_times,
                eligible=True,
            )
            res = model_inference.predict_observation(feats, availability_timestamp=float(wl.end_sec))
            prob = float(res["probability"])
            pred = int(res["prediction"])

        rec: Dict[str, Any] = {
            "subject_id": subject_pseudo_id,
            "window_index": wl.window_index,
            "start_sec": wl.start_sec,
            "end_sec": wl.end_sec,
            "stage_cat": wl.stage_cat,
            "is_full_sleep": wl.is_full_sleep,
            "is_full_s34": wl.is_full_s34,
            "obstructive_sleep_ov": wl.obstructive_sleep_ov,
            "all_ah_sleep_ov": wl.all_ah_sleep_ov,
            "central_mixed_sleep_ov": wl.central_mixed_sleep_ov,
            "pb_total_ov": wl.pb_total_ov,
            "possible_total_ov": wl.possible_total_ov,
            "event_types_all": wl.event_types_all,
            "target_a_obstr": wl.target_a_obstr,
            "target_a_status": wl.target_a_status,
            "target_b_all_ah": wl.target_b_all_ah,
            "target_b_status": wl.target_b_status,
            "target_c_obstr_no_pb_poss": wl.target_c_obstr_no_pb_poss,
            "target_c_all_ah_no_pb_poss": wl.target_c_all_ah_no_pb_poss,
            "target_d_central_mixed": wl.target_d_central_mixed,
            "sqe_overall": assessment.overall_status,
            "sqe_gate": assessment.model_gate_status,
            "sqe_eligible": assessment.model_eligible,
            "sqe_reasons": ";".join(assessment.reason_codes),
            "spo2_win_valid": int(assessment.spo2_status["valid_samples"]),
            "hr_win_valid": int(assessment.hr_status["valid_samples"]),
            "w_spo2_mean": w_spo2_mean,
            "w_hr_mean": w_hr_mean,
            "w_hr_std": w_hr_std,
            "model_prob_raw": prob,
            "model_pred_050": pred,
        }
        if collect_features_and_audit:
            for fname in APPROVED_16_PREDICTORS:
                rec[fname] = feats.get(fname, np.nan)
        rows.append(rec)

    return {
        "subject_id": subject_pseudo_id,
        "branch": branch.branch_name,
        "quality_engine_version": QUALITY_ENGINE_VERSION,
        "window_count": len(rows),
        "rows": rows,
    }
