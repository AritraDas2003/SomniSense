"""Phase 3C threshold-boundary and JSON serialization consistency tests."""

from __future__ import annotations

import math
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from app.config import Settings
from app.main import create_app
from app.model_engine import serialize_boundary_safe_score

API_KEY = "test-internal-ai-key-0123456789abcdef-0123456789"

BOUNDARY_CASES = [
    (0.4999990, 0, "COMPLETED", "NORMAL", 0.499999),
    (0.4999994, 0, "COMPLETED", "NORMAL", 0.499999),
    (0.4999995, 0, "COMPLETED", "NORMAL", 0.499999),
    (0.4999996, 0, "COMPLETED", "NORMAL", 0.499999),
    (0.4999999, 0, "COMPLETED", "NORMAL", 0.499999),
    (0.5000000, 1, "NEEDS_REVIEW", "APNEA_EVENT", 0.500000),
    (0.5000001, 1, "NEEDS_REVIEW", "APNEA_EVENT", 0.500000),
    (0.5000004, 1, "NEEDS_REVIEW", "APNEA_EVENT", 0.500000),
    (0.5000005, 1, "NEEDS_REVIEW", "APNEA_EVENT", 0.500001),
    (0.5000010, 1, "NEEDS_REVIEW", "APNEA_EVENT", 0.500001),
]


def test_boundary_safe_score_serialization_unit():
    for raw, pred, _, _, expected_serialized in BOUNDARY_CASES:
        actual = serialize_boundary_safe_score(raw, pred, threshold=0.50, decimals=6)
        assert actual == expected_serialized
        if pred == 0:
            assert actual < 0.50
        else:
            assert actual >= 0.50


def test_fastapi_roundtrip_preserves_threshold_boundary_and_sensor_quality():
    ctx = datetime(2026, 11, 27, 4, 0, 0, tzinfo=timezone.utc)
    win_start = ctx + timedelta(seconds=300)
    win_end = ctx + timedelta(seconds=360)
    readings = [
        {
            "id": f"r-{i}",
            "measuredAt": (ctx + timedelta(seconds=i)).isoformat().replace("+00:00", "Z"),
            "receivedAt": (ctx + timedelta(seconds=i)).isoformat().replace("+00:00", "Z"),
            "spo2": round(96.0 + 0.3 * math.sin(i / 5.0), 2),
            "heartRate": round(66.0 + 2.0 * math.sin(i / 4.0), 2),
        }
        for i in range(360)
    ]

    cfg = Settings(
        api_key=API_KEY,
        artifact_dir=AI_SERVICE_DIR / "artifacts" / "model_c",
        host="127.0.0.1",
        port=8090,
    )
    with TestClient(create_app(settings_override=cfg)) as client:
        engine = client.app.state.engine
        for raw, pred, exp_status, exp_class, exp_score in BOUNDARY_CASES:
            with patch.object(
                engine.inference,
                "predict_observation",
                return_value={"probability": raw, "prediction": pred, "decision_threshold": 0.50},
            ):
                resp = client.post(
                    "/internal/ai/evaluate-window",
                    headers={"X-Internal-AI-Key": API_KEY},
                    json={
                        "sessionId": "ses-boundary",
                        "contextStart": ctx.isoformat().replace("+00:00", "Z"),
                        "windowStart": win_start.isoformat().replace("+00:00", "Z"),
                        "windowEnd": win_end.isoformat().replace("+00:00", "Z"),
                        "readings": readings,
                    },
                )
                assert resp.status_code == 200
                body = resp.json()
                assert body["predictionStatus"] == exp_status
                assert body["predictedClass"] == exp_class
                assert body["confidenceScore"] == exp_score
                assert body["decisionThreshold"] == 0.50
                assert body["sensorQuality"]["overallStatus"] == "TRUSTWORTHY"
                assert body["sensorQuality"]["modelEligible"] is True
