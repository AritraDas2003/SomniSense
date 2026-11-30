"""
Comprehensive Phase 3B Sensor Quality Engine test suite:
- Reproduces historical B1-B8 fixtures & verifies gating before Model C v1.0.0.
- Verifies S2 synthetic scenarios (normal_sleep, severe_osa, moderate_hypopnea, cheyne_stokes_csa)
  retain Model C access without false rejection.
- Verifies missing channels, transient vs sustained noise, quantized calm SpO2, 1s spikes,
  gradual physiological changes, disconnect/reconnect, delayed readings, B9/C1-C5, fail-safe error
  gating, and performance latency/memory bounds.
"""

from __future__ import annotations

import math
import sys
import time
import tracemalloc
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = AI_SERVICE_DIR.parent
SIM_WORKER_DIR = REPO_ROOT / "simulator-worker"

if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))
if str(SIM_WORKER_DIR) not in sys.path:
    sys.path.insert(0, str(SIM_WORKER_DIR))

from app.config import Settings
from app.main import create_app
from app.sensor_quality import (
    LEGACY_QUALITY_ENGINE_VERSION,
    QUALITY_ENGINE_VERSION,
    SensorQualityConfig,
    assess_window_quality,
)


def _load_sim_engine_classes():
    saved = {k: v for k, v in sys.modules.items() if k == "app" or k.startswith("app.")}
    for k in list(saved):
        del sys.modules[k]
    sys.path.insert(0, str(SIM_WORKER_DIR))
    try:
        from app.engine.core import SimulationEngine as _SimEngine

        return _SimEngine
    finally:
        for k in list(sys.modules):
            if k == "app" or k.startswith("app."):
                del sys.modules[k]
        sys.modules.update(saved)
        if str(SIM_WORKER_DIR) in sys.path:
            sys.path.remove(str(SIM_WORKER_DIR))

API_KEY = "test-internal-ai-key-0123456789abcdef-0123456789"


def _make_client() -> TestClient:
    cfg = Settings(
        api_key=API_KEY,
        artifact_dir=AI_SERVICE_DIR / "artifacts" / "model_c",
        host="127.0.0.1",
        port=8090,
    )
    return TestClient(create_app(settings_override=cfg))


def _payload(ctx: datetime, spo2_fn, hr_fn, total_seconds: int = 360, skip=None):
    skip_set = set(skip or [])
    items = []
    for i in range(total_seconds):
        if i in skip_set:
            continue
        t = (ctx + timedelta(seconds=i)).isoformat().replace("+00:00", "Z")
        items.append(
            {
                "id": f"r-{i}",
                "measuredAt": t,
                "receivedAt": t,
                "spo2": spo2_fn(i),
                "heartRate": hr_fn(i),
            }
        )
    return items


def _evaluate(client: TestClient, session_id: str, ctx: datetime, win_offset: int, readings):
    win_start = ctx + timedelta(seconds=win_offset)
    win_end = win_start + timedelta(seconds=60)
    ctx_start = win_end - timedelta(seconds=360)
    return client.post(
        "/internal/ai/evaluate-window",
        headers={"X-Internal-AI-Key": API_KEY},
        json={
            "sessionId": session_id,
            "contextStart": ctx_start.isoformat().replace("+00:00", "Z"),
            "windowStart": win_start.isoformat().replace("+00:00", "Z"),
            "windowEnd": win_end.isoformat().replace("+00:00", "Z"),
            "readings": readings,
        },
    )


def test_b1_through_b8_historical_fixtures():
    ctx = datetime(2026, 11, 27, 0, 0, 0, tzinfo=timezone.utc)
    rng = np.random.default_rng(12345)
    noise_s = rng.normal(0.0, 2.5, size=360)
    noise_h = rng.normal(0.0, 11.5, size=360)

    with _make_client() as client:
        engine = client.app.state.engine
        with patch.object(engine.inference, "predict_observation", wraps=engine.inference.predict_observation) as spy:
            # B1 (<180s benign constancy following normal sleep variability) -> COMPLETED / TRUSTWORTHY
            b1 = _evaluate(
                client,
                "b1",
                ctx,
                300,
                _payload(
                    ctx,
                    lambda i: 97.0 if i >= 240 else round(96.0 + 0.5 * math.sin(i / 6.0), 2),
                    lambda i: 64.0 if i >= 240 else round(64.0 + 2.0 * math.sin(i / 4.0), 2),
                ),
            ).json()
            assert b1["predictionStatus"] == "COMPLETED"
            assert b1["inputQualityStatus"] == "VALID"
            assert b1["sensorQuality"]["overallStatus"] == "TRUSTWORTHY"
            assert b1["sensorQuality"]["qualityEngineVersion"] == QUALITY_ENGINE_VERSION

            calls_after_b1 = spy.call_count
            assert calls_after_b1 == 1

            # B2: Constant 88/72 -> must NOT produce NORMAL
            b2 = _evaluate(client, "b2", ctx, 300, _payload(ctx, lambda i: 88.0, lambda i: 72.0)).json()
            assert b2["predictionStatus"] == "REJECTED"
            assert b2["predictedClass"] is None
            assert b2["inputQualityStatus"] == "REJECTED"
            assert "SPO2_FLATLINE_SUSPECTED" in b2["errorMessage"]

            # B3: Constant 50/30 -> must NOT produce NORMAL
            b3 = _evaluate(client, "b3", ctx, 300, _payload(ctx, lambda i: 50.0, lambda i: 30.0)).json()
            assert b3["predictionStatus"] == "REJECTED"
            assert b3["predictedClass"] is None
            assert b3["inputQualityStatus"] == "REJECTED"
            assert "JOINT_SIGNAL_FREEZE" in b3["errorMessage"]

            # B4: Flat SpO2, variable HR -> DEGRADED uncertainty
            b4 = _evaluate(
                client,
                "b4",
                ctx,
                300,
                _payload(ctx, lambda i: 96.0, lambda i: round(68.0 + 6.0 * math.sin(i / 4.0), 2)),
            ).json()
            assert b4["predictionStatus"] == "REJECTED"
            assert b4["inputQualityStatus"] == "DEGRADED"
            assert "SPO2_FLATLINE_SUSPECTED" in b4["errorMessage"]

            # B5: Variable SpO2, flat HR -> DEGRADED uncertainty (no misleading APNEA_EVENT)
            b5 = _evaluate(
                client,
                "b5",
                ctx,
                300,
                _payload(ctx, lambda i: round(94.0 - 4.0 * math.sin(i / 5.0), 2), lambda i: 68.0),
            ).json()
            assert b5["predictionStatus"] == "REJECTED"
            assert b5["inputQualityStatus"] == "DEGRADED"
            assert "HR_FLATLINE_SUSPECTED" in b5["errorMessage"]

            # B6: Heavy noise -> REJECTED (no false APNEA_EVENT)
            b6 = _evaluate(
                client,
                "b6",
                ctx,
                300,
                _payload(
                    ctx,
                    lambda i: round(max(55.0, min(100.0, 96.0 + float(noise_s[i]))), 2),
                    lambda i: round(max(35.0, min(200.0, 70.0 + float(noise_h[i]))), 2),
                ),
            ).json()
            assert b6["predictionStatus"] == "REJECTED"
            assert b6["predictedClass"] is None
            assert b6["inputQualityStatus"] == "REJECTED"
            assert "EXCESSIVE_SIGNAL_NOISE" in b6["errorMessage"]

            # B7: Drift then stuck plateau
            def b7_spo2(i: int) -> float:
                if i < 300:
                    return 97.0
                offset = i - 300
                if offset < 35:
                    return round(97.0 - 0.25 * offset, 2)
                return 88.25

            b7 = _evaluate(
                client,
                "b7",
                ctx,
                300,
                _payload(ctx, b7_spo2, lambda i: round(66.0 + 1.5 * math.sin(i / 6.0), 2)),
            ).json()
            assert b7["predictionStatus"] == "REJECTED"
            assert b7["inputQualityStatus"] == "REJECTED"
            assert "SENSOR_DRIFT_SUSPECTED" in b7["errorMessage"]

            # None of B2..B7 invoked Model C predict_observation!
            assert spy.call_count == calls_after_b1

            # B8: Stuck (t=0..359) then active recovery (t=360..419) -> w1 recovers cleanly!
            def b8_spo2(i: int) -> float:
                return 88.0 if i < 360 else round(96.0 + 0.6 * math.sin(i / 5.0), 2)

            def b8_hr(i: int) -> float:
                return 72.0 if i < 360 else round(66.0 + 3.0 * math.sin(i / 4.0), 2)

            b8_readings = _payload(ctx, b8_spo2, b8_hr, total_seconds=420)
            b8_w0 = _evaluate(client, "b8-w0", ctx, 300, [r for r in b8_readings if r["measuredAt"] < (ctx + timedelta(seconds=360)).isoformat().replace("+00:00", "Z")]).json()
            b8_w1 = _evaluate(client, "b8-w1", ctx, 360, b8_readings).json()
            assert b8_w0["predictionStatus"] == "REJECTED"
            assert b8_w1["predictionStatus"] == "COMPLETED"
            assert b8_w1["inputQualityStatus"] == "VALID"


def test_valid_synthetic_physiological_scenarios_pass_to_model_c():
    SimulationEngine = _load_sim_engine_classes()
    ctx = datetime(2026, 11, 27, 1, 0, 0, tzinfo=timezone.utc)
    with _make_client() as client:
        for scenario_id in ("normal_sleep", "severe_osa", "moderate_hypopnea", "cheyne_stokes_csa"):
            sim = SimulationEngine(scenario_id=scenario_id, seed=42, cadence_hz=1.0)
            readings = []
            for s in range(420):
                sample = sim.generate_step(s + 1)
                t = (ctx + timedelta(seconds=s)).isoformat().replace("+00:00", "Z")
                readings.append(
                    {
                        "id": f"sim-{scenario_id}-{sample.step_number}",
                        "measuredAt": t,
                        "receivedAt": t,
                        "spo2": sample.spo2,
                        "heartRate": sample.heart_rate,
                    }
                )
            resp = _evaluate(client, f"sim-{scenario_id}", ctx, 360, readings)
            assert resp.status_code == 200
            body = resp.json()
            assert body["inputQualityStatus"] == "VALID", f"{scenario_id} blocked unexpectedly: {body}"
            assert body["predictionStatus"] in ("COMPLETED", "NEEDS_REVIEW")
            assert body["sensorQuality"]["overallStatus"] == "TRUSTWORTHY"


def test_edge_cases_spikes_missing_quantized_gradual_and_b9_interaction():
    ctx = datetime(2026, 11, 27, 2, 0, 0, tzinfo=timezone.utc)
    with _make_client() as client:
        # Missing SpO2 only / HR only / Both missing
        m_spo2 = _evaluate(client, "m-spo2", ctx, 300, _payload(ctx, lambda i: None, lambda i: 68.0)).json()
        m_hr = _evaluate(client, "m-hr", ctx, 300, _payload(ctx, lambda i: 96.0, lambda i: None)).json()
        m_both = _evaluate(client, "m-both", ctx, 300, _payload(ctx, lambda i: None, lambda i: None)).json()
        assert m_spo2["errorMessage"] == "SPO2:REJECT_EMPTY"
        assert m_hr["errorMessage"] == "HR:REJECT_EMPTY"
        assert m_both["errorMessage"] == "SPO2:REJECT_EMPTY;HR:REJECT_EMPTY"

        # Quantized calm SpO2 (1% steps 96/97) + calm HR -> VALID
        q_calm = _evaluate(
            client,
            "q-calm",
            ctx,
            300,
            _payload(ctx, lambda i: 96.0 if (i // 8) % 2 == 0 else 97.0, lambda i: 62.0 + (i % 3)),
        ).json()
        assert q_calm["inputQualityStatus"] == "VALID"

        # 1-second SpO2 spike & 1-second HR spike -> DEGRADED POSSIBLE_MOTION_ARTIFACT
        s_spike = _evaluate(
            client,
            "s-spike",
            ctx,
            300,
            _payload(ctx, lambda i: 82.0 if i == 330 else 96.5, lambda i: 66.0 + (i % 2)),
        ).json()
        assert s_spike["predictionStatus"] == "REJECTED"
        assert s_spike["inputQualityStatus"] == "DEGRADED"
        assert "POSSIBLE_MOTION_ARTIFACT" in s_spike["errorMessage"]

        h_spike = _evaluate(
            client,
            "h-spike",
            ctx,
            300,
            _payload(ctx, lambda i: 96.5, lambda i: 145.0 if i == 330 else 66.0 + (i % 2)),
        ).json()
        assert h_spike["predictionStatus"] == "REJECTED"
        assert h_spike["inputQualityStatus"] == "DEGRADED"
        assert "POSSIBLE_MOTION_ARTIFACT" in h_spike["errorMessage"]

        # Gradual physiological change (smooth 97 -> 94.5 without stuck plateau) -> VALID
        gradual = _evaluate(
            client,
            "gradual",
            ctx,
            300,
            _payload(
                ctx,
                lambda i: 97.0 if i < 300 else round(97.0 - 2.5 * ((i - 300) / 59.0) + 0.1 * math.sin(i), 2),
                lambda i: round(65.0 + 2.0 * math.sin(i / 5.0), 2),
            ),
        ).json()
        assert gradual["inputQualityStatus"] == "VALID"

        # Disconnect then reconnect (18s gap inside window -> REJECT_GAP_DOMINATED_18S, then clean window recovers)
        disc = _evaluate(
            client, "disc", ctx, 300, _payload(ctx, lambda i: 96.5, lambda i: 66.0 + (i % 2), skip=range(310, 328))
        ).json()
        assert disc["predictionStatus"] == "REJECTED"
        assert "REJECT_GAP_DOMINATED_18S" in disc["errorMessage"]

        # Stale data (only context readings [0..299], empty [300..359]) -> STALE_SENSOR_DATA in sensorQuality
        stale = _evaluate(
            client, "stale", ctx, 300, _payload(ctx, lambda i: 96.5, lambda i: 66.0, total_seconds=300)
        ).json()
        assert stale["predictionStatus"] == "REJECTED"
        assert "STALE_SENSOR_DATA" in stale["sensorQuality"]["reasonCodes"]

        # B9 interaction: single out-of-model SpO2=45.0 still emits SPO2:OUT_OF_MODEL_RANGE
        b9 = _evaluate(
            client,
            "b9-interact",
            ctx,
            300,
            _payload(ctx, lambda i: 45.0 if i == 320 else 96.5, lambda i: 66.0 + (i % 2)),
        ).json()
        assert b9["predictionStatus"] == "REJECTED"
        assert b9["errorMessage"] == "SPO2:OUT_OF_MODEL_RANGE"


def test_quality_engine_fail_safe_on_internal_exception_and_latency_benchmark():
    ctx = datetime(2026, 11, 27, 3, 0, 0, tzinfo=timezone.utc)
    with _make_client() as client:
        engine = client.app.state.engine
        with patch("app.model_engine.assess_window_quality", side_effect=RuntimeError("boom")):
            with patch.object(engine.inference, "predict_observation", wraps=engine.inference.predict_observation) as spy:
                resp = _evaluate(client, "failsafe", ctx, 300, _payload(ctx, lambda i: 96.5, lambda i: 66.0))
                assert resp.status_code == 200
                body = resp.json()
                assert body["predictionStatus"] == "REJECTED"
                assert body["inputQualityStatus"] == "REJECTED"
                assert body["errorMessage"] == "QUALITY_ENGINE_INTERNAL_ERROR"
                assert spy.call_count == 0

    # Micro-benchmark: 200 deterministic evaluations measuring latency and peak heap delta
    spo2_360 = np.array([96.0 + 0.5 * math.sin(i / 6.0) for i in range(360)], dtype=np.float64)
    hr_360 = np.array([66.0 + 2.0 * math.sin(i / 4.0) for i in range(360)], dtype=np.float64)
    statuses = ["VALID_MODEL_INPUT"] * 360

    tracemalloc.start()
    t0 = time.perf_counter()
    for _ in range(200):
        res = assess_window_quality(spo2_360, hr_360, statuses, statuses)
        assert res.quality_engine_version == QUALITY_ENGINE_VERSION
        assert res.model_eligible is True
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    _, peak_bytes = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    mean_ms = elapsed_ms / 200.0
    assert mean_ms < 10.0, f"Quality engine overhead too high: {mean_ms:.3f} ms"
    assert peak_bytes < 5 * 1024 * 1024


def test_phase3b_sqe_101_extended_freeze_boundaries_recovery_and_v1_0_0_legacy():
    statuses = ["VALID_MODEL_INPUT"] * 360

    # 1. Regression preservation for phase3b_sqe:1.0.0: full 360s constant 97/64 remains VALID under legacy config
    s_360_const = np.full(360, 97.0, dtype=np.float64)
    h_360_const = np.full(360, 64.0, dtype=np.float64)
    res_legacy = assess_window_quality(
        s_360_const, h_360_const, statuses, statuses, config=SensorQualityConfig.legacy_v1_0_0()
    )
    assert res_legacy.quality_engine_version == LEGACY_QUALITY_ENGINE_VERSION == "phase3b_sqe:1.0.0"
    assert res_legacy.model_eligible is True
    assert res_legacy.overall_status == "TRUSTWORTHY"

    # 2. phase3b_sqe:1.0.1 default rejects full 360s simultaneous freeze
    res_360_v101 = assess_window_quality(s_360_const, h_360_const, statuses, statuses)
    assert res_360_v101.quality_engine_version == "phase3b_sqe:1.0.1"
    assert res_360_v101.model_eligible is False
    assert res_360_v101.overall_status == "SENSOR_INTEGRITY_FAILURE"
    assert "JOINT_EXTENDED_FREEZE" in res_360_v101.reason_codes

    # 3. Exact 179s vs 180s simultaneous freeze boundary
    s_179 = np.array([96.5 if i <= 180 else 97.0 for i in range(360)], dtype=np.float64)
    h_179 = np.array([65.0 if i <= 180 else 64.0 for i in range(360)], dtype=np.float64)
    res_179 = assess_window_quality(s_179, h_179, statuses, statuses)
    assert res_179.metrics["joint_trailing_constant_seconds"] == 179
    assert res_179.model_eligible is True
    assert res_179.overall_status == "TRUSTWORTHY"

    s_180 = np.array([96.5 if i < 180 else 97.0 for i in range(360)], dtype=np.float64)
    h_180 = np.array([65.0 if i < 180 else 64.0 for i in range(360)], dtype=np.float64)
    res_180 = assess_window_quality(s_180, h_180, statuses, statuses)
    assert res_180.metrics["joint_trailing_constant_seconds"] == 180
    assert res_180.model_eligible is False
    assert res_180.overall_status == "SENSOR_INTEGRITY_FAILURE"
    assert "JOINT_EXTENDED_FREEZE" in res_180.reason_codes

    # 4. Non-simultaneous unrelated freezes must NOT trigger JOINT_EXTENDED_FREEZE
    s_non_sim = np.array(
        [97.0 if i < 200 else round(96.0 + 1.0 * math.sin(i / 4.0), 2) for i in range(360)],
        dtype=np.float64,
    )
    h_non_sim = np.array(
        [round(65.0 + 3.0 * math.sin(i / 4.0), 2) if i < 160 else 64.0 for i in range(360)],
        dtype=np.float64,
    )
    res_non_sim = assess_window_quality(s_non_sim, h_non_sim, statuses, statuses)
    assert "JOINT_EXTENDED_FREEZE" not in res_non_sim.reason_codes
    assert res_non_sim.overall_status == "DEGRADED_UNCERTAIN"
    assert "PARTIAL_CHANNEL_FAILURE" in res_non_sim.reason_codes

    # 5. One frozen channel (SpO2) with healthy sibling channel (HR) -> DEGRADED_UNCERTAIN, not JOINT_EXTENDED_FREEZE
    s_one = np.full(360, 97.0, dtype=np.float64)
    h_healthy = np.array([round(66.0 + 3.5 * math.sin(i / 4.0), 2) for i in range(360)], dtype=np.float64)
    res_one = assess_window_quality(s_one, h_healthy, statuses, statuses)
    assert "JOINT_EXTENDED_FREEZE" not in res_one.reason_codes
    assert res_one.overall_status == "DEGRADED_UNCERTAIN"
    assert "PARTIAL_CHANNEL_FAILURE" in res_one.reason_codes

    # 6. Genuine signal disconnection + extended freeze followed by healthy recovery -> post-recovery VALID
    s_rec = np.array(
        [97.0 if i < 200 else (np.nan if i < 220 else round(96.0 + 0.6 * math.sin(i / 5.0), 2)) for i in range(360)],
        dtype=np.float64,
    )
    h_rec = np.array(
        [64.0 if i < 200 else (np.nan if i < 220 else round(65.0 + 2.5 * math.sin(i / 4.0), 2)) for i in range(360)],
        dtype=np.float64,
    )
    rec_stats = ["MISSING" if np.isnan(s_rec[i]) else "VALID_MODEL_INPUT" for i in range(360)]
    res_rec = assess_window_quality(s_rec, h_rec, rec_stats, rec_stats)
    assert res_rec.model_eligible is True
    assert res_rec.overall_status == "TRUSTWORTHY"

    # 7. Healthy constant-looking resting physiological segments (mild 1% / 1 bpm quantization transitions) -> VALID
    s_calm = np.array([96.0 if (i // 40) % 2 == 0 else 97.0 for i in range(360)], dtype=np.float64)
    h_calm = np.array([64.0 if (i // 20) % 2 == 0 else 65.0 for i in range(360)], dtype=np.float64)
    res_calm = assess_window_quality(s_calm, h_calm, statuses, statuses)
    assert res_calm.model_eligible is True
    assert res_calm.overall_status == "TRUSTWORTHY"
