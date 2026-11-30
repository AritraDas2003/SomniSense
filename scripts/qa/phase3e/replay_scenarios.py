"""
Deterministic Fault-Injection Scenario Library for Phase 3E Workstream C.
Covers:
- Section A: Clean physiological streams (normal_sleep, severe_osa, moderate_hypopnea, cheyne_stokes_csa)
- Section B: BLE packet jitter, out-of-order, reverse, conflict & duplicate ordering
- Section C: Fragmented multi-batch recovery C.1 - C.10
- Section D: Phase 3B sensor-quality B1 - B8 fault injection
- Section E: Communication & sensor failures (dropouts, 5s/6s/15s/18s/30s/60s gaps, reconnects, freeze-on-reconnect, spikes, OOM, invalid timestamps)
"""

from __future__ import annotations

import math
import random
from datetime import datetime, timedelta
from typing import List, Optional

from scripts.qa.phase3e.physical_sensor_adapter import NormalizedSensorFrame
from scripts.qa.phase3e.physical_sensor_replay import (
    generate_physiological_frames,
    make_explicit_frame,
)


def build_constant_window(
    device_code: str,
    session_code: str,
    t0: datetime,
    start_sec: int,
    end_sec: int,
    spo2_val: Optional[float],
    hr_val: Optional[float],
    tag: str,
) -> List[NormalizedSensorFrame]:
    return [
        make_explicit_frame(
            device_code,
            session_code,
            t0 + timedelta(seconds=s),
            f"{device_code}-{tag}-{s:04d}",
            spo2_val,
            hr_val,
            seq=s + 1,
        )
        for s in range(start_sec, end_sec)
    ]


def build_b1_b8_frames(
    device_code: str,
    session_code: str,
    t0: datetime,
    case_id: str,
    seed: int = 4100,
) -> List[NormalizedSensorFrame]:
    """Builds exact physical-ingestion frame sequences for historical fixtures B1 - B8."""
    rng = random.Random(seed)
    frames: List[NormalizedSensorFrame] = []

    if case_id == "B1":
        return build_constant_window(device_code, session_code, t0, 0, 60, 97.0, 64.0, "b1")
    if case_id == "B2":
        return build_constant_window(device_code, session_code, t0, 0, 60, 88.0, 72.0, "b2")
    if case_id == "B3":
        return build_constant_window(device_code, session_code, t0, 0, 60, 50.0, 30.0, "b3")
    if case_id == "B4":
        for s in range(60):
            hr = round(65.0 + 10.0 * math.sin(2.0 * math.pi * s / 18.0) + rng.uniform(-1.5, 1.5), 2)
            frames.append(make_explicit_frame(device_code, session_code, t0 + timedelta(seconds=s), f"{device_code}-b4-{s:04d}", 97.0, hr, s + 1))
        return frames
    if case_id == "B5":
        for s in range(60):
            spo2 = round(max(84.0, min(98.0, 93.0 - 4.0 * math.sin(2.0 * math.pi * s / 30.0))), 2)
            frames.append(make_explicit_frame(device_code, session_code, t0 + timedelta(seconds=s), f"{device_code}-b5-{s:04d}", spo2, 68.0, s + 1))
        return frames
    if case_id == "B6":
        # Heavy continuous 1/f-like multi-step oscillation noise matching high MAD(|dSpO2|), high MAD(|dHR|)
        for s in range(60):
            s_noise = rng.choice([-1.0, 1.0]) * rng.uniform(1.5, 3.2)
            h_noise = rng.choice([-1.0, 1.0]) * rng.uniform(6.0, 14.0)
            frames.append(
                make_explicit_frame(
                    device_code,
                    session_code,
                    t0 + timedelta(seconds=s),
                    f"{device_code}-b6-{s:04d}",
                    round(max(50.0, min(100.0, 96.5 + s_noise)), 2),
                    round(max(30.0, min(220.0, 68.0 + h_noise)), 2),
                    s + 1,
                )
            )
        return frames
    if case_id == "B7":
        # Drift from 97 -> 91 over 0..39s followed by stuck plateau at 91.0 for 40..59s (>= 15s tail)
        for s in range(60):
            if s < 40:
                spo2 = round(97.0 - (6.0 * (s / 39.0)), 2)
                hr = round(68.0 + 1.5 * math.sin(s * 0.4), 2)
            else:
                spo2 = 91.0
                hr = 68.0
            frames.append(make_explicit_frame(device_code, session_code, t0 + timedelta(seconds=s), f"{device_code}-b7-{s:04d}", spo2, hr, s + 1))
        return frames
    if case_id == "B8":
        # Window 0 [0..60s): stuck 88/72 -> Window 1 [60..120s): clean recovery normal_sleep waveform
        stuck = build_constant_window(device_code, session_code, t0, 0, 60, 88.0, 72.0, "b8-stuck")
        valid = generate_physiological_frames(
            device_code=device_code,
            session_code=session_code,
            base_time=t0 + timedelta(seconds=60),
            duration_seconds=60,
            scenario_id="normal_sleep",
            seed=seed + 1,
            tag="b8-rec",
        )
        return stuck + valid
    raise ValueError(f"Unknown B-fixture case: {case_id}")


def build_gap_frames(
    device_code: str,
    session_code: str,
    t0: datetime,
    gap_start: int,
    gap_len: int,
    scenario_id: str = "normal_sleep",
    seed: int = 5100,
    tag: str = "gap",
) -> List[NormalizedSensorFrame]:
    full = generate_physiological_frames(
        device_code=device_code,
        session_code=session_code,
        base_time=t0,
        duration_seconds=60,
        scenario_id=scenario_id,
        seed=seed,
        tag=tag,
    )
    return [f for idx, f in enumerate(full) if not (gap_start <= idx < gap_start + gap_len)]
