"""
Deterministic Physical Stream Replay Engine (Phase 3E Workstream B).

Synthesizes reproducible physiological or corrupted telemetry streams, turns them into
NormalizedSensorFrame objects, and applies seeded BLE transport behaviors (batching, jitter,
out-of-order frames, reverse chunks, duplicate retries, partial-null channel splits,
disconnect/reconnect burst recovery, packet loss, and clock skew) strictly over HTTP ingestion.
"""

from __future__ import annotations

import random
import sys
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

REPO_ROOT = Path(__file__).resolve().parents[3]
SIM_WORKER_DIR = REPO_ROOT / "simulator-worker"
if str(SIM_WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(SIM_WORKER_DIR))

from app.engine.core import SimulationEngine  # noqa: E402

from scripts.qa.phase3e.physical_sensor_adapter import (  # noqa: E402
    AdapterTransmissionStats,
    NormalizedSensorFrame,
    PhysicalSensorIngestionClient,
    TransportDiagnostics,
)


@dataclass(frozen=True)
class ReplayProfileConfig:
    scenario_name: str
    seed: int = 31001
    sampling_hz: float = 1.0
    batch_size: int = 10
    max_jitter_ms: int = 0
    clock_skew_seconds: float = 0.0
    duplicate_probability: float = 0.0
    packet_loss_probability: float = 0.0
    out_of_order_packets: bool = False
    reverse_batch_order: bool = False
    split_channels: bool = False

    def to_dict(self) -> Dict[str, Any]:
        return {
            "scenarioName": self.scenario_name,
            "seed": self.seed,
            "samplingHz": self.sampling_hz,
            "batchSize": self.batch_size,
            "maxJitterMs": self.max_jitter_ms,
            "clockSkewSeconds": self.clock_skew_seconds,
            "duplicateProbability": self.duplicate_probability,
            "packetLossProbability": self.packet_loss_probability,
            "outOfOrderPackets": self.out_of_order_packets,
            "reverseBatchOrder": self.reverse_batch_order,
            "splitChannels": self.split_channels,
        }


def generate_physiological_frames(
    device_code: str,
    session_code: Optional[str],
    base_time: datetime,
    duration_seconds: int,
    scenario_id: str,
    seed: int,
    tag: str,
    start_second: int = 0,
    sampling_hz: float = 1.0,
    clock_skew_seconds: float = 0.0,
    spo2_override_fn: Optional[Callable[[int, float], Optional[float]]] = None,
    hr_override_fn: Optional[Callable[[int, float], Optional[float]]] = None,
) -> List[NormalizedSensorFrame]:
    """Generates deterministic NormalizedSensorFrame samples using canonical SimulationEngine waveforms."""
    if base_time.tzinfo is None:
        base_time = base_time.replace(tzinfo=timezone.utc)
    engine = SimulationEngine(
        scenario_id=scenario_id,
        seed=seed,
        cadence_hz=sampling_hz,
        playback_speed=1.0,
    )
    total_steps = int(round((start_second + duration_seconds) * sampling_hz))
    start_step = int(round(start_second * sampling_hz))
    frames: List[NormalizedSensorFrame] = []
    for step_idx in range(total_steps):
        sim = engine.generate_zero_based(step_idx)
        if step_idx < start_step:
            continue
        sec_offset = step_idx / float(sampling_hz) + float(clock_skew_seconds)
        measured_at = base_time + timedelta(seconds=sec_offset)
        spo2 = spo2_override_fn(step_idx, float(sim.spo2)) if spo2_override_fn else sim.spo2
        hr = hr_override_fn(step_idx, float(sim.heart_rate)) if hr_override_fn else sim.heart_rate
        key = f"{device_code}-{tag}-{step_idx:06d}"
        frames.append(
            NormalizedSensorFrame(
                device_code=device_code,
                session_code=session_code,
                measured_at=measured_at,
                reading_key=key,
                spo2=spo2,
                heart_rate=hr,
                source_type="PHYSICAL",
                diagnostics=TransportDiagnostics(sequence_number=step_idx + 1),
            )
        )
    return frames


def make_explicit_frame(
    device_code: str,
    session_code: Optional[str],
    measured_at: datetime,
    key: str,
    spo2: Optional[float],
    hr: Optional[float],
    seq: int = 0,
    retransmitted: bool = False,
) -> NormalizedSensorFrame:
    return NormalizedSensorFrame(
        device_code=device_code,
        session_code=session_code,
        measured_at=measured_at,
        reading_key=key,
        spo2=spo2,
        heart_rate=hr,
        source_type="PHYSICAL",
        diagnostics=TransportDiagnostics(sequence_number=seq, retransmitted=retransmitted),
    )


class PhysicalStreamReplayEngine:
    """Executes deterministic batch transmissions with reproducible network/BLE impairments."""

    def __init__(self, client: PhysicalSensorIngestionClient) -> None:
        self.client = client

    def prepare_delivery_batches(
        self,
        frames: List[NormalizedSensorFrame],
        config: ReplayProfileConfig,
    ) -> Tuple[List[List[NormalizedSensorFrame]], Dict[str, int]]:
        rng = random.Random(config.seed)
        delivered: List[NormalizedSensorFrame] = []
        dropped_count = 0
        dup_injected = 0

        for frame in frames:
            if config.packet_loss_probability > 0.0 and rng.random() < config.packet_loss_probability:
                dropped_count += 1
                continue
            if config.split_channels:
                # Emit independent SpO2-only and HR-only characteristic frames for the same timestamp
                delivered.append(
                    make_explicit_frame(
                        frame.device_code,
                        frame.session_code,
                        frame.measured_at,
                        f"{frame.reading_key}-s",
                        frame.spo2,
                        None,
                        seq=frame.diagnostics.sequence_number if frame.diagnostics else 0,
                    )
                )
                delivered.append(
                    make_explicit_frame(
                        frame.device_code,
                        frame.session_code,
                        frame.measured_at + timedelta(milliseconds=150),
                        f"{frame.reading_key}-h",
                        None,
                        frame.heart_rate,
                        seq=frame.diagnostics.sequence_number if frame.diagnostics else 0,
                    )
                )
            else:
                delivered.append(frame)

            if config.duplicate_probability > 0.0 and rng.random() < config.duplicate_probability:
                delivered.append(delivered[-1])
                dup_injected += 1

        if config.out_of_order_packets:
            rng.shuffle(delivered)

        batch_size = max(1, min(600, int(config.batch_size)))
        batches = [delivered[i : i + batch_size] for i in range(0, len(delivered), batch_size)]
        if config.reverse_batch_order:
            batches.reverse()

        summary = {
            "generatedCount": len(frames),
            "droppedPackets": dropped_count,
            "duplicatesInjected": dup_injected,
            "preparedFrames": len(delivered),
            "batchCount": len(batches),
        }
        return batches, summary

    def transmit_batches(
        self,
        device_code: str,
        session_code: Optional[str],
        batches: List[List[NormalizedSensorFrame]],
        stats: AdapterTransmissionStats,
    ) -> List[Dict[str, Any]]:
        responses: List[Dict[str, Any]] = []
        for batch in batches:
            responses.extend(
                self.client.send_batch(
                    device_code=device_code,
                    frames=batch,
                    session_code=session_code,
                    stats=stats,
                )
            )
        return responses
