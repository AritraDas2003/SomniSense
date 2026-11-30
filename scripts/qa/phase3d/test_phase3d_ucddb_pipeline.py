"""Deterministic unit tests for Phase 3D-B UCDDB research pipeline."""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

REPO_ROOT = Path(__file__).resolve().parents[3]
AI_DIR = REPO_ROOT / "ai-service"
for p in (str(REPO_ROOT), str(AI_DIR)):
    if p not in sys.path:
        sys.path.insert(0, p)

from app.signal_processing import BASELINE_BUFFER_SECONDS, StreamingRollingBaseline  # noqa: E402
from scripts.qa.phase3d.ucddb_annotation_parser import RespEvent, SleepEpoch  # noqa: E402
from scripts.qa.phase3d.ucddb_feature_and_model_runner import _fast_exact_rolling_baseline_slice  # noqa: E402
from scripts.qa.phase3d.ucddb_signal_preprocessor import (  # noqa: E402
    extract_causal_ecg_hr_1hz,
    preprocess_ucddb_8hz_block_mean,
    preprocess_ucddb_first_sample_decimate,
)
from scripts.qa.phase3d.ucddb_window_builder import build_ucddb_window_labels, merge_intervals  # noqa: E402


def test_fast_baseline_matches_streaming_baseline_bit_for_bit():
    rng = np.random.default_rng(123)
    arr = 95.0 + rng.normal(0.0, 1.5, size=360)
    arr[40:43] = np.nan  # 3s minor gap <= 5s
    arr[120:127] = np.nan  # 7s outage -> triggers reset + 60s warmup

    tracker = StreamingRollingBaseline(buffer_seconds=BASELINE_BUFFER_SECONDS)
    ref = np.array([tracker.update(None if np.isnan(v) else float(v)) for v in arr], dtype=np.float64)
    fast = _fast_exact_rolling_baseline_slice(arr)
    assert np.allclose(ref[300:], fast[300:], rtol=0.0, atol=0.0, equal_nan=True)


def test_8hz_block_mean_vs_mask_overshoot_and_decimate():
    spo2_8 = np.full(16, 98.0, dtype=np.float64)
    spo2_8[0] = 100.05  # EDF overshoot in second 0
    spo2_8[8:16] = 0.0   # Probe-off in second 1 -> NaN
    pulse_8 = np.full(16, 65.0, dtype=np.float64)

    b_clamp = preprocess_ucddb_8hz_block_mean(spo2_8, pulse_8, overshoot_policy="clamp")
    b_mask = preprocess_ucddb_8hz_block_mean(spo2_8, pulse_8, overshoot_policy="mask")
    b_dec = preprocess_ucddb_first_sample_decimate(spo2_8, pulse_8, overshoot_policy="mask")

    assert b_clamp.audit_counts["spo2_8hz_edf_overshoot_100_to_100_1"] == 1
    assert np.isclose(b_clamp.spo2_1hz[0], (100.0 + 7 * 98.0) / 8.0)
    assert np.isclose(b_mask.spo2_1hz[0], 98.0)
    assert np.isnan(b_clamp.spo2_1hz[1])
    assert np.isnan(b_dec.spo2_1hz[0])  # idx 0 was >100.0 and masked


def test_label_merging_and_pb_possible_quarantine():
    epochs = [
        SleepEpoch(0, 0.0, 30.0, "3", "SLEEP", False),
        SleepEpoch(1, 30.0, 60.0, "3", "SLEEP", False),
        SleepEpoch(2, 60.0, 90.0, "8", "UNKNOWN", False),
        SleepEpoch(3, 90.0, 120.0, "3", "SLEEP", False),
        SleepEpoch(4, 120.0, 150.0, "3", "SLEEP", False),
        SleepEpoch(5, 150.0, 180.0, "3", "SLEEP", False),
    ]
    events = [
        RespEvent(0, "00:00:05", "APNEA-O", 5.0, 17.0, 12.0, 90.0, 4.0, ""),
        RespEvent(1, "00:00:10", "HYP-C", 10.0, 22.0, 12.0, 90.0, 4.0, ""),
        RespEvent(2, "00:02:10", "PB", 130.0, 145.0, 15.0, None, None, "PB"),
    ]
    assert merge_intervals([(5.0, 17.0), (10.0, 22.0)]) == [(5.0, 22.0)]
    wins = build_ucddb_window_labels(180, epochs, events, window_duration=60, stride=10)
    w0 = wins[0]  # [0, 60) full sleep: APNEA-O=12s -> Target A=1, Target B=1 (merged union=17s, not 24s!)
    assert w0.is_full_sleep is True
    assert w0.obstructive_sleep_ov == 12.0
    assert w0.all_ah_sleep_ov == 17.0
    assert w0.target_a_obstr == 1
    assert w0.target_b_all_ah == 1

    # Windows crossing [60, 90) stage '8' (UNKNOWN) must be EXCLUDED
    assert wins[1].stage_cat == "UNKNOWN_OR_PARTIAL"
    assert wins[1].target_b_all_ah is None

    # Window [120, 180) has PB EVENT: quarantined from negative class
    w_pb = [w for w in wins if w.start_sec == 120][0]
    assert w_pb.is_full_sleep is True
    assert w_pb.pb_total_ov == 15.0
    assert w_pb.target_b_all_ah is None and w_pb.target_c_all_ah_no_pb_poss is None


def test_causal_ecg_hr_recovers_synthetic_60bpm_sinus():
    fs = 128.0
    n_sec = 20
    t = np.arange(int(n_sec * fs)) / fs
    ecg = np.zeros_like(t)
    # Place clean Gaussian QRS complexes at 1.0 Hz (60 BPM)
    for beat_t in np.arange(0.5, n_sec, 1.0):
        ecg += 1.5 * np.exp(-0.5 * ((t - beat_t) / 0.015) ** 2)
    hr_1hz, meta = extract_causal_ecg_hr_1hz(ecg, fs=fs, num_seconds=n_sec)
    valid = hr_1hz[~np.isnan(hr_1hz)]
    assert len(valid) >= 15
    assert abs(float(np.median(valid)) - 60.0) <= 2.0
    assert meta["valid_beats_retained"] >= 15
