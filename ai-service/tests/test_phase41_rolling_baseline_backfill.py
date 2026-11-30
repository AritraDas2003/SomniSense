"""
Phase 4.1 Workstream E (AUD-005): Deterministic investigation of causal 300s rolling-baseline
context sensitivity vs Stage 3A 60s window coverage eligibility and SimpleImputer fallback.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from app.config import Settings
from app.model_engine import ModelCEngine
from app.sensor_quality import assess_window_quality
from app.signal_processing import (
    BASELINE_BUFFER_SECONDS,
    StreamingRollingBaseline,
    build_1hz_causal_grid_with_metadata,
    extract_16_features,
)


def _eval_engine() -> ModelCEngine:
    cfg = Settings(
        api_key="test-internal-ai-key-0123456789abcdef-0123456789",
        artifact_dir=Path(__file__).resolve().parents[1] / "artifacts" / "model_c",
        host="127.0.0.1",
        port=8090,
    )
    return ModelCEngine(cfg)


def test_aud005_partial_context_triggers_median_imputation_while_window_stays_valid():
    """
    Demonstrates the verified AUD-005 mechanism:
    - Phase 3B / 3A SQE gates strictly on [300, 360) window coverage/integrity, NOT [0, 300) context.
    - When [0, 300) context has <240 valid samples (e.g. session start or delayed burst before backfill),
      `spo2_rolling_baseline` and `spo2_max_desaturation_depth` are NaN.
    - Frozen Model C still executes cleanly using `SimpleImputer(median=95.0, depth=3.0)` rather than
      deferring inference, altering probability vs full 98.5% / 90.0% baselines.
    """
    t0 = datetime(2026, 11, 29, 0, 0, 0, tzinfo=timezone.utc)
    win_start = t0 + timedelta(seconds=300)
    win_end = t0 + timedelta(seconds=360)

    # Identical 60s active evaluation window [300..359]: mild dip from 97 -> 93%
    def win_spo2(sec: int) -> float:
        return round(97.0 - 4.0 * math.sin(math.pi * (sec - 300) / 59.0), 2)

    def win_hr(sec: int) -> float:
        return round(65.0 + 3.0 * math.sin(sec / 4.0), 2)

    # Case 1: Empty preceding [0..299] context (60/60 window-only) -> VALID, NaN baseline -> median imputed
    only_window_readings = [
        SimpleNamespace(
            id=f"w-{s}",
            measured_at=t0 + timedelta(seconds=s),
            received_at=t0 + timedelta(seconds=s),
            spo2=win_spo2(s),
            heart_rate=win_hr(s),
        )
        for s in range(300, 360)
    ]

    # Case 2: Partial 200s preceding context [100..299] + 60s window [300..359] = 260 samples ending
    # only with 200 prior samples at t=300 (hits 240 total by t=340 -> last 20s get baseline; first 40s NaN!)
    partial_ctx_readings = [
        SimpleNamespace(
            id=f"p-{s}",
            measured_at=t0 + timedelta(seconds=s),
            received_at=t0 + timedelta(seconds=s),
            spo2=98.5 if s < 300 else win_spo2(s),
            heart_rate=64.0 if s < 300 else win_hr(s),
        )
        for s in range(120, 360)
    ]

    # Case 3: Full 300s preceding baseline at 98.5% -> continuous real baseline across all 60s
    full_ctx_high = [
        SimpleNamespace(
            id=f"f-{s}",
            measured_at=t0 + timedelta(seconds=s),
            received_at=t0 + timedelta(seconds=s),
            spo2=98.5 if s < 300 else win_spo2(s),
            heart_rate=64.0 + (s % 2) if s < 300 else win_hr(s),
        )
        for s in range(360)
    ]

    # Case 4: Full 300s preceding baseline at 91.5% (chronic mild hypoxemia)
    full_ctx_low = [
        SimpleNamespace(
            id=f"l-{s}",
            measured_at=t0 + timedelta(seconds=s),
            received_at=t0 + timedelta(seconds=s),
            spo2=91.5 if s < 300 else win_spo2(s),
            heart_rate=64.0 + (s % 2) if s < 300 else win_hr(s),
        )
        for s in range(360)
    ]

    # Verify exact feature extraction behavior first
    grid_empty = build_1hz_causal_grid_with_metadata(t0, win_end, only_window_readings)
    sqe_empty = assess_window_quality(
        grid_empty["spo2"], grid_empty["heart_rate"], grid_empty["spo2_statuses"], grid_empty["hr_statuses"]
    )
    assert sqe_empty.model_eligible is True
    assert sqe_empty.overall_status == "TRUSTWORTHY"

    sb_empty = StreamingRollingBaseline()
    base_empty = np.array([sb_empty.update(None if np.isnan(v) else float(v)) for v in grid_empty["spo2"]])
    feats_empty = extract_16_features(
        grid_empty["spo2"][BASELINE_BUFFER_SECONDS:],
        grid_empty["heart_rate"][BASELINE_BUFFER_SECONDS:],
        base_empty[BASELINE_BUFFER_SECONDS:],
        grid_empty["timestamps"][BASELINE_BUFFER_SECONDS:],
        eligible=True,
    )
    assert math.isnan(feats_empty["spo2_rolling_baseline"])
    assert math.isnan(feats_empty["spo2_max_desaturation_depth"])

    engine = _eval_engine()
    res_empty = engine.evaluate_window("aud005-empty", win_start, win_end, t0, only_window_readings)
    res_part = engine.evaluate_window("aud005-part", win_start, win_end, t0, partial_ctx_readings)
    res_high = engine.evaluate_window("aud005-high", win_start, win_end, t0, full_ctx_high)
    res_low = engine.evaluate_window("aud005-low", win_start, win_end, t0, full_ctx_low)

    for res in (res_empty, res_part, res_high, res_low):
        assert res["inputQualityStatus"] == "VALID"
        assert res["predictionStatus"] in ("COMPLETED", "NEEDS_REVIEW")

    # Identical 60s window emits measurably different Model C scores depending on context arrival!
    assert res_empty["confidenceScore"] != res_high["confidenceScore"]
    assert res_high["confidenceScore"] != res_low["confidenceScore"]
