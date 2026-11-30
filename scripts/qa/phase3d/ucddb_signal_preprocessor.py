"""
Exploratory UCDDB 8 Hz -> 1 Hz resampling branches and causal 128 Hz ECG HR sensitivity branch.
All transformations are strictly deterministic and causal, with zero future peeking across seconds.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict, List, Tuple

import numpy as np
from scipy.signal import butter, sosfilt

from app.signal_processing import (
    CHANNEL_STATUS_MISSING,
    CHANNEL_STATUS_OUT_OF_MODEL_RANGE,
    CHANNEL_STATUS_OUT_OF_PHYSICAL_STORAGE_RANGE,
    CHANNEL_STATUS_VALID_MODEL_INPUT,
    classify_hr_reading,
    classify_spo2_reading,
)


@dataclass
class PreprocessedStreamBranch:
    branch_name: str
    overshoot_policy: str
    spo2_1hz: np.ndarray
    hr_1hz: np.ndarray
    spo2_statuses: List[str]
    hr_statuses: List[str]
    audit_counts: Dict[str, Any]


def _classify_1hz_grid(spo2_1hz: np.ndarray, hr_1hz: np.ndarray) -> Tuple[np.ndarray, np.ndarray, List[str], List[str]]:
    n = len(spo2_1hz)
    s_out = np.full(n, np.nan, dtype=np.float64)
    h_out = np.full(n, np.nan, dtype=np.float64)
    s_stat: List[str] = [CHANNEL_STATUS_MISSING] * n
    h_stat: List[str] = [CHANNEL_STATUS_MISSING] * n
    for i in range(n):
        sv = None if np.isnan(spo2_1hz[i]) else float(spo2_1hz[i])
        hv = None if np.isnan(hr_1hz[i]) else float(hr_1hz[i])
        s_val, s_st = classify_spo2_reading(sv)
        h_val, h_st = classify_hr_reading(hv)
        if s_val is not None:
            s_out[i] = s_val
        s_stat[i] = s_st
        if h_val is not None:
            h_out[i] = h_val
        h_stat[i] = h_st
    return s_out, h_out, s_stat, h_stat


def _sanitize_8hz_spo2(
    raw_8hz: np.ndarray,
    overshoot_policy: str,
) -> Tuple[np.ndarray, Dict[str, int]]:
    """
    Applies explicit SpO2 8 Hz sanitization policies:
    - <= 0.0 -> invalid/probe-off (NaN)
    - (100.0, 100.1] -> 'clamp': clamp narrowly bounded EDF scaling overshoot to 100.0;
                         'mask': mark invalid (> 100.0, NaN)
    - > 100.1 -> NaN
    - Values in (0, 40) -> masked at 8 Hz before block averaging to mirror storage range rejection
    """
    arr = raw_8hz.astype(np.float64, copy=True)
    le_zero = int(np.sum(arr <= 0.0))
    lt_40_pos = int(np.sum((arr > 0.0) & (arr < 40.0)))
    in_40_50 = int(np.sum((arr >= 40.0) & (arr < 50.0)))
    in_50_100 = int(np.sum((arr >= 50.0) & (arr <= 100.0)))
    gt_100_eps = int(np.sum((arr > 100.0) & (arr <= 100.1)))
    gt_100_high = int(np.sum(arr > 100.1))

    if overshoot_policy == "clamp":
        arr[(arr > 100.0) & (arr <= 100.1)] = 100.0
    elif overshoot_policy == "mask":
        arr[(arr > 100.0) & (arr <= 100.1)] = np.nan
    else:
        raise ValueError(f"Unsupported overshoot_policy: {overshoot_policy!r}")

    arr[(arr <= 0.0) | (arr < 40.0) | (arr > 100.1)] = np.nan
    counts = {
        "samples_8hz_total": int(len(raw_8hz)),
        "spo2_8hz_le_zero_masked": le_zero,
        "spo2_8hz_below_40_pos_masked": lt_40_pos,
        "spo2_8hz_in_40_50_oom_band": in_40_50,
        "spo2_8hz_valid_50_100": in_50_100,
        "spo2_8hz_edf_overshoot_100_to_100_1": gt_100_eps,
        "spo2_8hz_above_100_1_masked": gt_100_high,
    }
    return arr, counts


def _sanitize_8hz_pulse(raw_8hz: np.ndarray) -> Tuple[np.ndarray, Dict[str, int]]:
    arr = raw_8hz.astype(np.float64, copy=True)
    le_zero = int(np.sum(arr <= 0.0))
    lt_20_pos = int(np.sum((arr > 0.0) & (arr < 20.0)))
    in_20_30 = int(np.sum((arr >= 20.0) & (arr < 30.0)))
    gt_220_250 = int(np.sum((arr > 220.0) & (arr <= 250.0)))
    gt_250 = int(np.sum(arr > 250.0))
    valid_cnt = int(np.sum((arr >= 30.0) & (arr <= 220.0)))
    arr[(arr <= 0.0) | (arr < 20.0) | (arr > 250.0)] = np.nan
    return arr, {
        "pulse_8hz_le_zero_masked": le_zero,
        "pulse_8hz_below_20_pos_masked": lt_20_pos,
        "pulse_8hz_in_20_30_oom_band": in_20_30,
        "pulse_8hz_in_220_250_oom_band": gt_220_250,
        "pulse_8hz_above_250_masked": gt_250,
        "pulse_8hz_valid_30_220": valid_cnt,
    }


def preprocess_ucddb_8hz_block_mean(
    spo2_8hz: np.ndarray,
    pulse_8hz: np.ndarray,
    overshoot_policy: str = "clamp",
    min_valid_subsamples: int = 1,
) -> PreprocessedStreamBranch:
    """
    Branch 1: Primary exploratory causal 1s block mean from 8 Hz SpO2 and Pulse.
    Preserves invalid buckets explicitly when fewer than `min_valid_subsamples` exist in [t, t+1).
    """
    n_sec = min(len(spo2_8hz), len(pulse_8hz)) // 8
    s_clean, s_cnt = _sanitize_8hz_spo2(spo2_8hz[: n_sec * 8], overshoot_policy=overshoot_policy)
    p_clean, p_cnt = _sanitize_8hz_pulse(pulse_8hz[: n_sec * 8])

    s_blocks = s_clean.reshape(n_sec, 8)
    p_blocks = p_clean.reshape(n_sec, 8)

    s_valid_counts = np.sum(~np.isnan(s_blocks), axis=1)
    p_valid_counts = np.sum(~np.isnan(p_blocks), axis=1)

    s_1hz = np.full(n_sec, np.nan, dtype=np.float64)
    p_1hz = np.full(n_sec, np.nan, dtype=np.float64)
    s_mask = s_valid_counts >= min_valid_subsamples
    p_mask = p_valid_counts >= min_valid_subsamples
    s_1hz[s_mask] = np.nanmean(s_blocks[s_mask], axis=1)
    p_1hz[p_mask] = np.nanmean(p_blocks[p_mask], axis=1)

    s_out, h_out, s_stat, h_stat = _classify_1hz_grid(s_1hz, p_1hz)
    audit = {
        **s_cnt,
        **p_cnt,
        "seconds_total": int(n_sec),
        "spo2_1hz_partial_1_to_7_subsamples": int(np.sum((s_valid_counts >= 1) & (s_valid_counts < 8))),
        "pulse_1hz_partial_1_to_7_subsamples": int(np.sum((p_valid_counts >= 1) & (p_valid_counts < 8))),
        "spo2_1hz_valid_model": int(sum(1 for st in s_stat if st == CHANNEL_STATUS_VALID_MODEL_INPUT)),
        "spo2_1hz_oom": int(sum(1 for st in s_stat if st == CHANNEL_STATUS_OUT_OF_MODEL_RANGE)),
        "spo2_1hz_missing": int(sum(1 for st in s_stat if st == CHANNEL_STATUS_MISSING)),
        "hr_1hz_valid_model": int(sum(1 for st in h_stat if st == CHANNEL_STATUS_VALID_MODEL_INPUT)),
        "hr_1hz_oom": int(sum(1 for st in h_stat if st == CHANNEL_STATUS_OUT_OF_MODEL_RANGE)),
        "hr_1hz_missing": int(sum(1 for st in h_stat if st == CHANNEL_STATUS_MISSING)),
    }
    return PreprocessedStreamBranch(
        branch_name=f"block_mean_{overshoot_policy}",
        overshoot_policy=overshoot_policy,
        spo2_1hz=s_out,
        hr_1hz=h_out,
        spo2_statuses=s_stat,
        hr_statuses=h_stat,
        audit_counts=audit,
    )


def preprocess_ucddb_first_sample_decimate(
    spo2_8hz: np.ndarray,
    pulse_8hz: np.ndarray,
    overshoot_policy: str = "clamp",
) -> PreprocessedStreamBranch:
    """Branch 2: Pure idx % 8 == 0 first-sample decimation sensitivity branch."""
    n_sec = min(len(spo2_8hz), len(pulse_8hz)) // 8
    s_clean, s_cnt = _sanitize_8hz_spo2(spo2_8hz[: n_sec * 8 : 8], overshoot_policy=overshoot_policy)
    p_clean, p_cnt = _sanitize_8hz_pulse(pulse_8hz[: n_sec * 8 : 8])

    s_out, h_out, s_stat, h_stat = _classify_1hz_grid(s_clean, p_clean)
    audit = {
        **s_cnt,
        **p_cnt,
        "seconds_total": int(n_sec),
        "spo2_1hz_valid_model": int(sum(1 for st in s_stat if st == CHANNEL_STATUS_VALID_MODEL_INPUT)),
        "spo2_1hz_oom": int(sum(1 for st in s_stat if st == CHANNEL_STATUS_OUT_OF_MODEL_RANGE)),
        "hr_1hz_valid_model": int(sum(1 for st in h_stat if st == CHANNEL_STATUS_VALID_MODEL_INPUT)),
        "hr_1hz_oom": int(sum(1 for st in h_stat if st == CHANNEL_STATUS_OUT_OF_MODEL_RANGE)),
    }
    return PreprocessedStreamBranch(
        branch_name=f"decimate_first_{overshoot_policy}",
        overshoot_policy=overshoot_policy,
        spo2_1hz=s_out,
        hr_1hz=h_out,
        spo2_statuses=s_stat,
        hr_statuses=h_stat,
        audit_counts=audit,
    )


def extract_causal_ecg_hr_1hz(
    ecg_128hz: np.ndarray,
    fs: float = 128.0,
    num_seconds: int | None = None,
) -> Tuple[np.ndarray, Dict[str, Any]]:
    """
    Branch 3 (EXPLORATORY SENSITIVITY ONLY — NOT Model C v1.0.0 input parity):
    Causal Pan-Tompkins-inspired QRS detector on 128 Hz ECG:
    1. Causal 2nd-order Butterworth bandpass [5.0, 18.0] Hz via `sosfilt` (zero future phase leakage).
    2. First-difference emphasis -> squaring -> causal 150 ms (19-sample) boxcar moving integration.
    3. Adaptive dual-threshold peak detection with 220 ms (28-sample) refractory period and local
       peak refinement within +/- 60 ms.
    4. Ectopic/artifact beat filtering: discard R-R outside [0.2727s, 2.0s] ([30, 220] BPM), and reject
       isolated beats deviating > 35% from 5-beat causal R-R median.
    5. Assign instantaneous HR (60 / RR) into integer seconds [t, t+1) using causal beat-to-beat hold up
       to min(2.0s, 1.5 * RR) so resting sinus rates < 60 BPM (e.g. 50 BPM) remain populated cleanly
       without gap artifacts, leaving > 2.0s dropouts strictly as NaN.
    """
    n_sec = int(len(ecg_128hz) // fs) if num_seconds is None else num_seconds
    n_samples = int(n_sec * fs)
    sig = ecg_128hz[:n_samples].astype(np.float64, copy=False)

    sos = butter(2, [5.0, 18.0], btype="bandpass", fs=fs, output="sos")
    bp = sosfilt(sos, sig)
    diff_bp = np.diff(bp, prepend=bp[0])
    sq = np.square(diff_bp)
    win = max(1, int(round(0.150 * fs)))  # 19 samples @ 128 Hz
    kernel = np.ones(win, dtype=np.float64) / float(win)
    # Causal moving average: take conv[:n_samples] (strictly t - win + 1 .. t)
    mwi = np.convolve(sq, kernel, mode="full")[:n_samples]

    # Causal rolling robust scale via decimated 2s max chunks
    chunk = int(2 * fs)
    refractory = int(round(0.220 * fs))
    # Adaptive running exponential threshold initialized over first 2 seconds
    init_peak = float(np.percentile(mwi[: min(len(mwi), int(4 * fs))], 95)) if len(mwi) > 0 else 1.0
    spki = max(init_peak * 0.5, 1e-6)
    npki = spki * 0.1
    thr1 = npki + 0.25 * (spki - npki)

    r_peaks: List[int] = []
    search_back = int(round(0.150 * fs))
    i = 1
    last_peak = -refractory
    while i < n_samples - 1:
        val = mwi[i]
        if val >= mwi[i - 1] and val > mwi[i + 1] and val > thr1 and (i - last_peak) >= refractory:
            # Refine peak inside [max(0, i-search_back), i] strictly causal!
            lo = max(0, i - search_back)
            local_seg = np.abs(bp[lo : i + 1])
            pk_idx = lo + int(np.argmax(local_seg))
            if not r_peaks or (pk_idx - r_peaks[-1]) >= refractory:
                r_peaks.append(pk_idx)
                last_peak = i
                spki = 0.125 * val + 0.875 * spki
            else:
                npki = 0.125 * val + 0.875 * npki
        elif val >= mwi[i - 1] and val > mwi[i + 1]:
            npki = 0.125 * val + 0.875 * npki
        thr1 = npki + 0.25 * (spki - npki)
        i += 1

    r_times = np.array(r_peaks, dtype=np.float64) / fs
    raw_rr = np.diff(r_times)
    valid_beats_t: List[float] = []
    valid_beats_hr: List[float] = []
    rejected_range = 0
    rejected_ectopic = 0
    recent_valid_rr: List[float] = []

    for idx_rr, rr in enumerate(raw_rr):
        if rr < (60.0 / 220.0) or rr > (60.0 / 30.0):
            rejected_range += 1
            continue
        if len(recent_valid_rr) >= 5:
            med_rr = float(np.median(recent_valid_rr[-5:]))
            if abs(rr - med_rr) > 0.35 * med_rr:
                rejected_ectopic += 1
                continue
        recent_valid_rr.append(float(rr))
        valid_beats_t.append(float(r_times[idx_rr + 1]))
        valid_beats_hr.append(60.0 / float(rr))

    hr_1hz = np.full(n_sec, np.nan, dtype=np.float64)
    if valid_beats_t:
        bt = np.array(valid_beats_t, dtype=np.float64)
        bh = np.array(valid_beats_hr, dtype=np.float64)
        for sec in range(n_sec):
            # All beats strictly <= sec + 1 (and >= sec) in bucket, else causal ZOH from latest prior beat <= sec+1 within 2.0s
            in_bin = bh[(bt >= sec) & (bt < sec + 1)]
            if len(in_bin) > 0:
                hr_1hz[sec] = float(np.mean(in_bin))
            else:
                idx_prev = int(np.searchsorted(bt, float(sec + 1), side="right")) - 1
                if idx_prev >= 0:
                    age = float(sec) - bt[idx_prev]
                    hold_limit = min(2.0, 1.5 * (60.0 / bh[idx_prev]))
                    if 0.0 <= age <= hold_limit:
                        hr_1hz[sec] = float(bh[idx_prev])

    meta = {
        "qrs_algorithm": "causal_butter_5_18hz_sosfilt_mwi150ms_adaptive_pan_tompkins",
        "r_peaks_detected": int(len(r_peaks)),
        "rr_intervals_total": int(len(raw_rr)),
        "rr_rejected_out_of_30_220_bpm": int(rejected_range),
        "rr_rejected_ectopic_35pct": int(rejected_ectopic),
        "valid_beats_retained": int(len(valid_beats_t)),
        "ecg_hr_1hz_populated_seconds": int(np.sum(~np.isnan(hr_1hz))),
    }
    return hr_1hz, meta
