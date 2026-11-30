"""Artifact integrity, zero-fitting, 16-feature parity, and 1 Hz timestamp contract tests."""

from __future__ import annotations

import random
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import pytest

AI_SERVICE_DIR = Path(__file__).resolve().parents[1]
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from app.config import EXPECTED_MODEL_SHA256, EXPECTED_SCHEMA_SHA256, Settings
from app.model_engine import ModelCEngine, compute_sha256
from app.signal_processing import (
    APPROVED_16_PREDICTORS,
    CHANNEL_STATUS_MALFORMED,
    CHANNEL_STATUS_MISSING,
    CHANNEL_STATUS_OUT_OF_MODEL_RANGE,
    CHANNEL_STATUS_OUT_OF_PHYSICAL_STORAGE_RANGE,
    CHANNEL_STATUS_VALID_MODEL_INPUT,
    build_1hz_causal_grid,
    build_1hz_causal_grid_with_metadata,
    classify_hr_reading,
    classify_spo2_reading,
    evaluate_channel_quality,
    extract_16_features,
    validate_hr_reading,
    validate_spo2_reading,
)


def _settings() -> Settings:
    return Settings(
        api_key="test-internal-ai-key-0123456789abcdef-0123456789",
        artifact_dir=AI_SERVICE_DIR / "artifacts" / "model_c",
        host="127.0.0.1",
        port=8090,
    )


def test_frozen_artifact_hashes_and_zero_fitting():
    cfg = _settings()
    assert compute_sha256(cfg.artifact_dir / "model_c_pipeline.joblib") == EXPECTED_MODEL_SHA256
    assert compute_sha256(cfg.artifact_dir / "feature_schema.json") == EXPECTED_SCHEMA_SHA256

    engine = ModelCEngine(cfg)
    pipe = engine.inference.pipeline
    coef_before = pipe.named_steps["classifier"].coef_.copy()
    intercept_before = pipe.named_steps["classifier"].intercept_.copy()
    mean_before = pipe.named_steps["scaler"].mean_.copy()
    stats_before = pipe.named_steps["imputer"].statistics_.copy()

    t0 = datetime(2026, 11, 26, 0, 0, 0, tzinfo=timezone.utc)
    readings = [
        SimpleNamespace(
            id=f"r-{i}",
            measured_at=t0 + timedelta(seconds=i),
            received_at=t0 + timedelta(seconds=i, milliseconds=200),
            spo2=97.0,
            heart_rate=64.0 + (i % 2),
        )
        for i in range(360)
    ]
    res = engine.evaluate_window(
        session_id="ses-1",
        window_start=t0 + timedelta(seconds=300),
        window_end=t0 + timedelta(seconds=360),
        context_start=t0,
        readings=readings,
    )
    assert res["predictionStatus"] == "COMPLETED"
    assert res["predictedClass"] == "NORMAL"
    assert res["confidenceScore"] < 0.50

    np.testing.assert_array_equal(pipe.named_steps["classifier"].coef_, coef_before)
    np.testing.assert_array_equal(pipe.named_steps["classifier"].intercept_, intercept_before)
    np.testing.assert_array_equal(pipe.named_steps["scaler"].mean_, mean_before)
    np.testing.assert_array_equal(pipe.named_steps["imputer"].statistics_, stats_before)


def test_16_feature_schema_ordering_and_probability_parity():
    engine = ModelCEngine(_settings())
    spo2 = np.array([86.0 if i % 2 == 0 else 88.0 for i in range(60)], dtype=np.float64)
    hr = np.array([72.0 + (i % 5) for i in range(60)], dtype=np.float64)
    base = np.full(60, 96.0, dtype=np.float64)
    times = np.arange(60.0, dtype=np.float64)

    feats = extract_16_features(spo2, hr, base, times, eligible=True)
    assert list(feats.keys()) == APPROVED_16_PREDICTORS

    direct_vec = np.array([feats[k] for k in APPROVED_16_PREDICTORS], dtype=np.float64).reshape(1, -1)
    expected_prob = float(engine.inference.pipeline.predict_proba(direct_vec)[0, 1])
    res = engine.inference.predict_observation(feats, availability_timestamp=360.0)
    assert abs(float(res["probability"]) - expected_prob) < 1e-9
    assert res["decision_threshold"] == 0.50


def test_1hz_timestamp_bucketing_duplicates_subsecond_and_sanitization():
    ctx_start = datetime(2026, 11, 26, 0, 0, 0, tzinfo=timezone.utc)
    win_end = ctx_start + timedelta(seconds=360)

    # Unsorted readings, sub-second timestamps, duplicate bucket with tie-breaker, out-of-range values
    readings = [
        SimpleNamespace(
            id="b-later",
            measured_at=ctx_start + timedelta(seconds=10, milliseconds=800),
            received_at=ctx_start + timedelta(seconds=11),
            spo2=95.0,
            heart_rate=70.0,
        ),
        SimpleNamespace(
            id="a-earlier",
            measured_at=ctx_start + timedelta(seconds=10, milliseconds=200),
            received_at=ctx_start + timedelta(seconds=11),
            spo2=99.0,
            heart_rate=60.0,
        ),
        # Out-of-range physiological values (accepted by ingestion [40,100]/[20,250] but sanitized here)
        SimpleNamespace(
            id="c-oor",
            measured_at=ctx_start + timedelta(seconds=11),
            received_at=ctx_start + timedelta(seconds=12),
            spo2=45.0,
            heart_rate=240.0,
        ),
        # Outside [context_start, window_end) -> excluded
        SimpleNamespace(
            id="d-out",
            measured_at=win_end,
            received_at=win_end,
            spo2=96.0,
            heart_rate=65.0,
        ),
    ]

    spo2_arr, hr_arr, _ = build_1hz_causal_grid(ctx_start, win_end, readings)
    assert spo2_arr.shape == (360,)
    assert spo2_arr[10] == 95.0  # deterministic last-write-wins at bucket 10
    assert hr_arr[10] == 70.0
    assert np.isnan(spo2_arr[11])  # 45.0 sanitized to NaN
    assert np.isnan(hr_arr[11])    # 240.0 sanitized to NaN
    assert np.isnan(spo2_arr[0])   # missing second remains NaN

    assert validate_spo2_reading(49.9) is None
    assert validate_spo2_reading(50.0) == 50.0
    assert validate_hr_reading(29.9) is None
    assert validate_hr_reading(30.0) == 30.0


def test_channel_wise_partial_null_aggregation_c1_and_c2():
    ctx_start = datetime(2026, 11, 26, 0, 0, 0, tzinfo=timezone.utc)
    win_end = ctx_start + timedelta(seconds=360)

    readings = [
        # Bucket 10 (C1): SpO2 first, then NULL-SpO2 / HR -> SpO2=95.0 must survive
        SimpleNamespace(id="c1-a", measured_at=ctx_start + timedelta(seconds=10, milliseconds=100), received_at=None, spo2=95.0, heart_rate=None),
        SimpleNamespace(id="c1-b", measured_at=ctx_start + timedelta(seconds=10, milliseconds=400), received_at=None, spo2=None, heart_rate=72.0),
        # Bucket 11 (C2): HR first, then SpO2 / NULL-HR -> HR=68.0 must survive
        SimpleNamespace(id="c2-a", measured_at=ctx_start + timedelta(seconds=11, milliseconds=100), received_at=None, spo2=None, heart_rate=68.0),
        SimpleNamespace(id="c2-b", measured_at=ctx_start + timedelta(seconds=11, milliseconds=400), received_at=None, spo2=96.0, heart_rate=None),
        # Bucket 12: Both-null trailing reading must not wipe either channel
        SimpleNamespace(id="both-1", measured_at=ctx_start + timedelta(seconds=12, milliseconds=100), received_at=None, spo2=94.0, heart_rate=66.0),
        SimpleNamespace(id="both-2", measured_at=ctx_start + timedelta(seconds=12, milliseconds=500), received_at=None, spo2=None, heart_rate=None),
        # Bucket 14: Out-of-model then later valid in same bucket -> valid wins on that channel
        SimpleNamespace(id="oor-then-valid-1", measured_at=ctx_start + timedelta(seconds=14, milliseconds=100), received_at=None, spo2=45.0, heart_rate=None),
        SimpleNamespace(id="oor-then-valid-2", measured_at=ctx_start + timedelta(seconds=14, milliseconds=300), received_at=None, spo2=93.0, heart_rate=64.0),
        # Bucket 15: Valid then out-of-model on SpO2 only -> SpO2 becomes OUT_OF_MODEL_RANGE, HR=63.0 untouched
        SimpleNamespace(id="valid-then-oor-1", measured_at=ctx_start + timedelta(seconds=15, milliseconds=100), received_at=None, spo2=93.0, heart_rate=63.0),
        SimpleNamespace(id="valid-then-oor-2", measured_at=ctx_start + timedelta(seconds=15, milliseconds=300), received_at=None, spo2=45.0, heart_rate=None),
    ]

    grid = build_1hz_causal_grid_with_metadata(ctx_start, win_end, readings)
    assert grid["spo2"][10] == 95.0 and grid["hr_statuses"][10] == CHANNEL_STATUS_VALID_MODEL_INPUT
    assert grid["heart_rate"][10] == 72.0 and grid["spo2_statuses"][10] == CHANNEL_STATUS_VALID_MODEL_INPUT
    assert grid["spo2"][11] == 96.0
    assert grid["heart_rate"][11] == 68.0
    assert grid["spo2"][12] == 94.0 and grid["heart_rate"][12] == 66.0
    # Bucket 13 has zero readings -> must NOT forward-fill from bucket 12
    assert np.isnan(grid["spo2"][13]) and grid["spo2_statuses"][13] == CHANNEL_STATUS_MISSING
    assert np.isnan(grid["heart_rate"][13]) and grid["hr_statuses"][13] == CHANNEL_STATUS_MISSING
    # Bucket 14 recovered by valid reading in same bucket
    assert grid["spo2"][14] == 93.0 and grid["spo2_statuses"][14] == CHANNEL_STATUS_VALID_MODEL_INPUT
    assert grid["heart_rate"][14] == 64.0
    # Bucket 15 SpO2 out-of-model while sibling HR stays valid
    assert np.isnan(grid["spo2"][15]) and grid["spo2_statuses"][15] == CHANNEL_STATUS_OUT_OF_MODEL_RANGE
    assert grid["heart_rate"][15] == 63.0 and grid["hr_statuses"][15] == CHANNEL_STATUS_VALID_MODEL_INPUT


def test_canonical_classification_bounds_and_invalid_vs_empty():
    assert classify_spo2_reading(None) == (None, CHANNEL_STATUS_MISSING)
    assert classify_spo2_reading("") == (None, CHANNEL_STATUS_MISSING)
    assert classify_spo2_reading("-") == (None, CHANNEL_STATUS_MISSING)
    assert classify_spo2_reading(True) == (None, CHANNEL_STATUS_MALFORMED)
    assert classify_spo2_reading(float("nan")) == (None, CHANNEL_STATUS_MALFORMED)
    assert classify_spo2_reading(float("inf")) == (None, CHANNEL_STATUS_MALFORMED)
    assert classify_spo2_reading("bad") == (None, CHANNEL_STATUS_MALFORMED)
    assert classify_spo2_reading(39.9) == (None, CHANNEL_STATUS_OUT_OF_PHYSICAL_STORAGE_RANGE)
    assert classify_spo2_reading(100.1) == (None, CHANNEL_STATUS_OUT_OF_PHYSICAL_STORAGE_RANGE)
    assert classify_spo2_reading(40.0) == (None, CHANNEL_STATUS_OUT_OF_MODEL_RANGE)
    assert classify_spo2_reading(49.99) == (None, CHANNEL_STATUS_OUT_OF_MODEL_RANGE)
    assert classify_spo2_reading(50.0) == (50.0, CHANNEL_STATUS_VALID_MODEL_INPUT)
    assert classify_spo2_reading(100.0) == (100.0, CHANNEL_STATUS_VALID_MODEL_INPUT)

    assert classify_hr_reading(False) == (None, CHANNEL_STATUS_MALFORMED)
    assert classify_hr_reading(float("-inf")) == (None, CHANNEL_STATUS_MALFORMED)
    assert classify_hr_reading(19.9) == (None, CHANNEL_STATUS_OUT_OF_PHYSICAL_STORAGE_RANGE)
    assert classify_hr_reading(250.1) == (None, CHANNEL_STATUS_OUT_OF_PHYSICAL_STORAGE_RANGE)
    assert classify_hr_reading(20.0) == (None, CHANNEL_STATUS_OUT_OF_MODEL_RANGE)
    assert classify_hr_reading(29.99) == (None, CHANNEL_STATUS_OUT_OF_MODEL_RANGE)
    assert classify_hr_reading(220.01) == (None, CHANNEL_STATUS_OUT_OF_MODEL_RANGE)
    assert classify_hr_reading(250.0) == (None, CHANNEL_STATUS_OUT_OF_MODEL_RANGE)
    assert classify_hr_reading(30.0) == (30.0, CHANNEL_STATUS_VALID_MODEL_INPUT)
    assert classify_hr_reading(220.0) == (220.0, CHANNEL_STATUS_VALID_MODEL_INPUT)

    # All-malformed readings must report REJECT_INVALID_VALUES, not REJECT_EMPTY
    q_invalid = evaluate_channel_quality(
        np.full(60, np.nan, dtype=np.float64),
        expected_samples=60,
        bucket_statuses=[CHANNEL_STATUS_MALFORMED] * 60,
    )
    assert q_invalid["quality_state"] == "INVALID_INPUT"
    assert q_invalid["rejection_reason"] == "REJECT_INVALID_VALUES"

    # Truly missing readings must still report REJECT_EMPTY
    q_empty = evaluate_channel_quality(
        np.full(60, np.nan, dtype=np.float64),
        expected_samples=60,
        bucket_statuses=[CHANNEL_STATUS_MISSING] * 60,
    )
    assert q_empty["quality_state"] == "EMPTY"
    assert q_empty["rejection_reason"] == "REJECT_EMPTY"


def test_c5_deterministic_ordering_permutations_duplicates_and_conflicts():
    ctx_start = datetime(2026, 11, 26, 0, 0, 0, tzinfo=timezone.utc)
    win_end = ctx_start + timedelta(seconds=360)

    canonical_readings = [
        # Identical measured_at, different received_at -> later received_at wins per channel
        SimpleNamespace(
            id="r-early-recv",
            measured_at=ctx_start + timedelta(seconds=20, milliseconds=250),
            received_at=ctx_start + timedelta(seconds=21),
            spo2=94.0,
            heart_rate=65.0,
        ),
        SimpleNamespace(
            id="r-late-recv",
            measured_at=ctx_start + timedelta(seconds=20, milliseconds=250),
            received_at=ctx_start + timedelta(seconds=25),
            spo2=97.0,
            heart_rate=None,
        ),
        # Identical measured_at AND received_at, different id -> lexicographically larger id wins
        SimpleNamespace(
            id="id-1",
            measured_at=ctx_start + timedelta(seconds=21),
            received_at=ctx_start + timedelta(seconds=22),
            spo2=91.0,
            heart_rate=70.0,
        ),
        SimpleNamespace(
            id="id-2",
            measured_at=ctx_start + timedelta(seconds=21),
            received_at=ctx_start + timedelta(seconds=22),
            spo2=98.0,
            heart_rate=74.0,
        ),
        # Delayed partial-null merge across arrival
        SimpleNamespace(
            id="p-spo2",
            measured_at=ctx_start + timedelta(seconds=22, milliseconds=100),
            received_at=ctx_start + timedelta(seconds=23),
            spo2=95.0,
            heart_rate=None,
        ),
        SimpleNamespace(
            id="p-hr",
            measured_at=ctx_start + timedelta(seconds=22, milliseconds=100),
            received_at=ctx_start + timedelta(seconds=40),
            spo2=None,
            heart_rate=69.0,
        ),
        # Conflicting valid vs out-of-model on SpO2 only -> SpO2 becomes OUT_OF_MODEL_RANGE, HR stays 71.0
        SimpleNamespace(
            id="c-valid",
            measured_at=ctx_start + timedelta(seconds=23),
            received_at=ctx_start + timedelta(seconds=24),
            spo2=95.0,
            heart_rate=71.0,
        ),
        SimpleNamespace(
            id="c-oor",
            measured_at=ctx_start + timedelta(seconds=23),
            received_at=ctx_start + timedelta(seconds=26),
            spo2=45.0,
            heart_rate=None,
        ),
    ]

    baseline = build_1hz_causal_grid_with_metadata(ctx_start, win_end, canonical_readings)
    rng = random.Random(42)
    for _ in range(5):
        shuffled = list(canonical_readings)
        rng.shuffle(shuffled)
        permuted = build_1hz_causal_grid_with_metadata(ctx_start, win_end, shuffled)
        np.testing.assert_array_equal(permuted["spo2"], baseline["spo2"])
        np.testing.assert_array_equal(permuted["heart_rate"], baseline["heart_rate"])
        assert permuted["spo2_statuses"] == baseline["spo2_statuses"]
        assert permuted["hr_statuses"] == baseline["hr_statuses"]

    assert baseline["spo2"][20] == 97.0
    assert baseline["heart_rate"][20] == 65.0
    assert baseline["spo2"][21] == 98.0
    assert baseline["heart_rate"][21] == 74.0
    assert baseline["spo2"][22] == 95.0
    assert baseline["heart_rate"][22] == 69.0
    assert np.isnan(baseline["spo2"][23])
    assert baseline["spo2_statuses"][23] == CHANNEL_STATUS_OUT_OF_MODEL_RANGE
    assert baseline["heart_rate"][23] == 71.0
    assert np.isnan(baseline["spo2"][24]) and baseline["spo2_statuses"][24] == CHANNEL_STATUS_MISSING

    # Duplicate identical (measured_at, received_at, id) breaks tie deterministically by input_index
    dup_id_grid = build_1hz_causal_grid_with_metadata(
        ctx_start,
        win_end,
        [
            SimpleNamespace(id="same", measured_at=ctx_start + timedelta(seconds=30), received_at=ctx_start + timedelta(seconds=31), spo2=90.0, heart_rate=60.0),
            SimpleNamespace(id="same", measured_at=ctx_start + timedelta(seconds=30), received_at=ctx_start + timedelta(seconds=31), spo2=96.0, heart_rate=64.0),
        ],
    )
    assert dup_id_grid["spo2"][30] == 96.0
    assert dup_id_grid["heart_rate"][30] == 64.0
