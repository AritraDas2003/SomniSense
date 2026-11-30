"""
Phase 3A.2 parity checks verifying that Java BackfillCoverageReadiness criteria (>=48/60 per channel,
longest_gap <= 5s, zero unresolved out-of-model samples) align 100% with the Python Phase 3B
Sensor Quality Engine and frozen Model C sidecar behavior.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

from app.config import Settings
from app.model_engine import ModelCEngine
from app.sensor_quality import assess_window_quality
from app.signal_processing import build_1hz_causal_grid_with_metadata


@dataclass
class SampleRow:
    id: str
    measured_at: datetime
    received_at: datetime
    spo2: Optional[float]
    heart_rate: Optional[float]


def _make_range(t0: datetime, start_sec: int, end_sec: int, recv_offset_sec: int = 0):
    rows = []
    for s in range(start_sec, end_sec):
        # Smooth realistic physiological waveform
        spo2 = 96.5 - (0.3 * ((s % 5) - 2))
        hr = 68.0 + (1.5 * ((s % 6) - 2.5))
        rows.append(
            SampleRow(
                id=f"00000000-0000-0000-0000-{s:012d}",
                measured_at=t0 + timedelta(seconds=s),
                received_at=t0 + timedelta(seconds=max(s, recv_offset_sec)),
                spo2=spo2,
                heart_rate=hr,
            )
        )
    return rows


def test_phase3a2_fragmented_four_batch_sequence_aligns_with_python_sqe_and_model_c():
    t0 = datetime(2026, 11, 28, 10, 0, 0, tzinfo=timezone.utc)
    ctx_start = t0 - timedelta(seconds=300)
    win_end = t0 + timedelta(seconds=60)
    cfg = Settings(
        api_key="test-internal-ai-key-0123456789abcdef-0123456789",
        artifact_dir=Path(__file__).resolve().parents[1] / "artifacts" / "model_c",
        host="127.0.0.1",
        port=8090,
    )
    engine = ModelCEngine(cfg)

    # Batch 1: 0-20s -> REJECTED (40s gap > 15s -> REJECT_GAP_DOMINATED_40S)
    b1 = _make_range(t0, 0, 20)
    r1 = engine.evaluate_window("sess-3a2", t0, win_end, ctx_start, b1)
    assert r1["predictionStatus"] == "REJECTED"
    assert "REJECT_GAP_DOMINATED_40S" in r1["errorMessage"]

    # Batch 2: 20-35s -> 35/60 still REJECTED (25s gap > 15s -> REJECT_GAP_DOMINATED_25S)
    b2 = b1 + _make_range(t0, 20, 35, recv_offset_sec=80)
    r2 = engine.evaluate_window("sess-3a2", t0, win_end, ctx_start, b2)
    assert r2["predictionStatus"] == "REJECTED"
    assert "REJECT_GAP_DOMINATED_25S" in r2["errorMessage"]

    # Batch 3 contiguous: 35-50s -> 50/60 STILL has 10s trailing gap [50..60) -> REJECTED (SENSITIVITY_ONLY_GAP_10S)!
    # Matches Phase 3A.2 readiness pre-check holding back until gap <= 5s.
    b3_contiguous = b2 + _make_range(t0, 35, 50, recv_offset_sec=95)
    r3_cont = engine.evaluate_window("sess-3a2", t0, win_end, ctx_start, b3_contiguous)
    assert r3_cont["predictionStatus"] == "REJECTED"
    assert "SENSITIVITY_ONLY_GAP_10S" in r3_cont["errorMessage"]

    # Batch 4 contiguous: 50-60s -> 60/60 -> COMPLETED / TRUSTWORTHY
    b4 = b3_contiguous + _make_range(t0, 50, 60, recv_offset_sec=110)
    r4 = engine.evaluate_window("sess-3a2", t0, win_end, ctx_start, b4)
    assert r4["predictionStatus"] in ("COMPLETED", "NEEDS_REVIEW")
    assert r4["inputQualityStatus"] == "VALID"
    assert r4["sensorQuality"]["overallStatus"] == "TRUSTWORTHY"

    # Batch 3 gap-compliant variant: 0-20s + 20-35s + 40-60s (55/60, 5s gap [35..40)) -> TRUSTWORTHY & eligible!
    b3_gap5 = b2 + _make_range(t0, 40, 60, recv_offset_sec=95)
    r3_gap5 = engine.evaluate_window("sess-3a2-gap5", t0, win_end, ctx_start, b3_gap5)
    assert r3_gap5["predictionStatus"] in ("COMPLETED", "NEEDS_REVIEW")
    assert r3_gap5["inputQualityStatus"] == "VALID"


def test_phase3a2_readiness_boundaries_match_assess_window_quality_exactly():
    t0 = datetime(2026, 11, 28, 10, 0, 0, tzinfo=timezone.utc)
    ctx_start = t0 - timedelta(seconds=300)
    win_end = t0 + timedelta(seconds=60)

    def eval_masks(miss_spo2: set[int], miss_hr: set[int]):
        rows = []
        for s in range(60):
            rows.append(
                SampleRow(
                    id=f"00000000-0000-0000-0000-{s:012d}",
                    measured_at=t0 + timedelta(seconds=s),
                    received_at=t0 + timedelta(seconds=s),
                    spo2=None if s in miss_spo2 else 96.5 - (0.3 * ((s % 5) - 2)),
                    heart_rate=None if s in miss_hr else 68.0 + (1.5 * ((s % 6) - 2.5)),
                )
            )
        grid = build_1hz_causal_grid_with_metadata(ctx_start, win_end, rows)
        return assess_window_quality(
            grid["spo2"], grid["heart_rate"], grid["spo2_statuses"], grid["hr_statuses"]
        )

    miss_13 = {2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50}
    miss_12_gap5 = {10, 11, 12, 13, 14, 25, 26, 27, 28, 29, 40, 41}
    miss_12_gap6 = {10, 11, 12, 13, 14, 15, 30, 31, 32, 33, 45, 46}

    assert eval_masks(miss_13, miss_13).model_eligible is False  # 47/60
    assert eval_masks(miss_12_gap5, miss_12_gap5).model_eligible is True  # 48/60 gap=5s
    assert eval_masks(miss_12_gap5, miss_13).model_eligible is False  # 48/60 vs 47/60
    assert eval_masks(miss_12_gap6, miss_12_gap6).model_eligible is False  # 48/60 gap=6s
