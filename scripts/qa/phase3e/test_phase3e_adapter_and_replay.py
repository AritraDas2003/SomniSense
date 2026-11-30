"""Offline deterministic unit tests for Phase 3E physical sensor adapter & stream replay engine."""

from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.qa.phase3e.physical_sensor_adapter import (  # noqa: E402
    AdapterTransmissionStats,
    ChannelClassification,
    NormalizedSensorFrame,
    TransportDiagnostics,
    classify_heart_rate,
    classify_spo2,
)
from scripts.qa.phase3e.physical_sensor_replay import (  # noqa: E402
    PhysicalStreamReplayEngine,
    ReplayProfileConfig,
    generate_physiological_frames,
)
from scripts.qa.phase3e.replay_scenarios import build_b1_b8_frames, build_gap_frames  # noqa: E402


class _FakeClient:
    def __init__(self) -> None:
        self.batches = []

    def send_batch(self, device_code, frames, session_code=None, stats=None):
        items = [f.to_ingestion_item() for f in frames]
        self.batches.append({"deviceCode": device_code, "sessionCode": session_code, "readings": items})
        if stats is not None:
            stats.record_success(
                len(items),
                {"accepted": len(items), "duplicates": 0, "outOfModelRange": 0, "rejected": []},
                1.5,
            )
        return [{"accepted": len(items), "duplicates": 0}]


def test_adapter_contract_bounds_and_payload_mapping():
    assert classify_spo2(None) == ChannelClassification.MISSING
    assert classify_spo2(39.99) == ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE
    assert classify_spo2(40.00) == ChannelClassification.OUT_OF_MODEL_RANGE
    assert classify_spo2(49.99) == ChannelClassification.OUT_OF_MODEL_RANGE
    assert classify_spo2(50.00) == ChannelClassification.VALID_MODEL_INPUT
    assert classify_spo2(100.00) == ChannelClassification.VALID_MODEL_INPUT
    assert classify_spo2(100.01) == ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE
    assert classify_spo2(True) == ChannelClassification.MALFORMED

    assert classify_heart_rate(None) == ChannelClassification.MISSING
    assert classify_heart_rate(19.99) == ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE
    assert classify_heart_rate(20.00) == ChannelClassification.OUT_OF_MODEL_RANGE
    assert classify_heart_rate(29.99) == ChannelClassification.OUT_OF_MODEL_RANGE
    assert classify_heart_rate(30.00) == ChannelClassification.VALID_MODEL_INPUT
    assert classify_heart_rate(220.00) == ChannelClassification.VALID_MODEL_INPUT
    assert classify_heart_rate(220.01) == ChannelClassification.OUT_OF_MODEL_RANGE
    assert classify_heart_rate(250.00) == ChannelClassification.OUT_OF_MODEL_RANGE
    assert classify_heart_rate(250.01) == ChannelClassification.OUT_OF_PHYSICAL_STORAGE_RANGE

    frame = NormalizedSensorFrame(
        device_code="PHY-TEST-01",
        session_code="SES-TEST-01",
        measured_at=datetime(2026, 11, 28, 12, 0, 5, tzinfo=timezone.utc),
        reading_key="PHY-TEST-01-seq-5",
        spo2=96.234,
        heart_rate=68.789,
        diagnostics=TransportDiagnostics(sequence_number=5, rssi_dbm=-62, battery_percent=88),
    )
    ok, issues = frame.validate_for_contract()
    assert ok and issues == []
    dto = frame.to_ingestion_item()
    assert dto == {
        "readingKey": "PHY-TEST-01-seq-5",
        "measuredAt": "2026-11-28T12:00:05.000000Z",
        "spo2": 96.23,
        "heartRate": 68.79,
        "signalQuality": None,
    }
    # Ensure transport-only diagnostics & simulator fields never leak into DTO
    assert "rssi_dbm" not in json.dumps(dto)
    assert "battery_percent" not in json.dumps(dto)


def test_seeded_replay_is_bit_deterministic_and_preserves_counts():
    t0 = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
    cfg = ReplayProfileConfig(
        scenario_name="jitter_and_split",
        seed=777,
        batch_size=12,
        duplicate_probability=0.25,
        packet_loss_probability=0.10,
        out_of_order_packets=True,
        reverse_batch_order=True,
        split_channels=True,
    )
    client_a = _FakeClient()
    client_b = _FakeClient()
    engine_a = PhysicalStreamReplayEngine(client_a)  # type: ignore[arg-type]
    engine_b = PhysicalStreamReplayEngine(client_b)  # type: ignore[arg-type]

    f_a = generate_physiological_frames("PHY-01", "SES-01", t0, 60, "severe_osa", seed=1234, tag="osa")
    f_b = generate_physiological_frames("PHY-01", "SES-01", t0, 60, "severe_osa", seed=1234, tag="osa")
    batches_a, meta_a = engine_a.prepare_delivery_batches(f_a, cfg)
    batches_b, meta_b = engine_b.prepare_delivery_batches(f_b, cfg)
    assert meta_a == meta_b
    assert [
        [x.to_ingestion_item() for x in b] for b in batches_a
    ] == [
        [x.to_ingestion_item() for x in b] for b in batches_b
    ]

    stats = AdapterTransmissionStats()
    stats.add_generated(len(f_a))
    engine_a.transmit_batches("PHY-01", "SES-01", batches_a, stats)
    snap = stats.to_dict()
    assert snap["generatedFrames"] == 60
    assert snap["sentFrames"] == meta_a["preparedFrames"]
    assert snap["acceptedReadings"] == meta_a["preparedFrames"]


def test_scenario_library_b1_through_b8_and_gap_lengths():
    t0 = datetime(2026, 11, 28, 12, 0, 0, tzinfo=timezone.utc)
    for case in ("B1", "B2", "B3", "B4", "B5", "B6", "B7"):
        frames = build_b1_b8_frames("PHY-X", "SES-X", t0, case)
        assert len(frames) == 60
    b8 = build_b1_b8_frames("PHY-X", "SES-X", t0, "B8")
    assert len(b8) == 120
    assert b8[0].spo2 == 88.0 and b8[59].spo2 == 88.0
    assert b8[60].spo2 > 93.0

    gap5 = build_gap_frames("PHY-X", "SES-X", t0, gap_start=20, gap_len=5)
    gap6 = build_gap_frames("PHY-X", "SES-X", t0, gap_start=20, gap_len=6)
    assert len(gap5) == 55
    assert len(gap6) == 54
