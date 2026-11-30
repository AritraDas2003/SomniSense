"""
Deterministic unit and synthetic-fixture verification tests for Phase 3D-C MESA pipeline.

Strict guard: all tests operate strictly on ephemeral synthetic fixtures generated inside
pytest `tmp_path` directories; no restricted NSRR MESA files exist or are accessed.
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pytest

from app.signal_processing import APPROVED_16_PREDICTORS, StreamingRollingBaseline
from scripts.qa.phase3d.mesa.mesa_edf_inventory import inspect_edf_header, scan_mesa_edf_directory
from scripts.qa.phase3d.mesa.mesa_exceptions import evaluate_recording_policy
from scripts.qa.phase3d.mesa.mesa_oxstatus_parser import parse_oxstatus_array
from scripts.qa.phase3d.mesa.mesa_signal_reader import read_mesa_1hz_signals
from scripts.qa.phase3d.mesa.mesa_validation_runner import (
    EXPECTED_MODEL_C_HASHES,
    _write_synthetic_edf,
    evaluate_subject_signals,
    main as runner_main,
    run_dry_run_verification,
    verify_frozen_model_c_hashes,
)
from scripts.qa.phase3d.mesa.mesa_window_builder import build_mesa_windows
from scripts.qa.phase3d.mesa.mesa_xml_parser import (
    CAT_HYPOPNEA_30_50,
    CAT_HYPOPNEA_GT50_UNSURE,
    CAT_OBSTRUCTIVE_APNEA,
    compare_profusion_and_nsrr_xml,
    parse_mesa_xml,
)
from scripts.qa.phase3d.ucddb_feature_and_model_runner import _fast_exact_rolling_baseline_slice
from app.model_engine import _load_frozen_inference_module
from scripts.qa.phase3d.mesa import AI_SERVICE_DIR


def _build_matching_xml_pair(tmp_path: Path, n_epochs: int = 24) -> tuple[Path, Path]:
    prof_path = tmp_path / "mesa-sleep-9999-profusion.xml"
    nsrr_path = tmp_path / "mesa-sleep-9999-nsrr.xml"

    # 1. Profusion XML
    p_root = ET.Element("CMPStudyConfig")
    ET.SubElement(p_root, "EpochLength").text = "30"
    p_stages = ET.SubElement(p_root, "SleepStages")

    # 2. NSRR XML
    n_root = ET.Element("PSGAnnotation")
    ET.SubElement(n_root, "EpochLength").text = "30"
    n_evs = ET.SubElement(n_root, "ScoredEvents")

    stage_pairs = [
        ("0", "Wake|0"),
        ("2", "Stage 2 sleep|2"),
        ("3", "Stage 3 sleep|3"),
        ("5", "REM sleep|5"),
    ]
    for idx in range(n_epochs):
        if idx < 2:
            p_code, n_code = stage_pairs[0]
        elif 8 <= idx < 12:
            p_code, n_code = stage_pairs[2]
        elif idx >= 20:
            p_code, n_code = stage_pairs[3]
        else:
            p_code, n_code = stage_pairs[1]

        ET.SubElement(p_stages, "SleepStage").text = p_code
        se = ET.SubElement(n_evs, "ScoredEvent")
        ET.SubElement(se, "EventType").text = "Stages|Stages"
        ET.SubElement(se, "EventConcept").text = n_code
        ET.SubElement(se, "Start").text = str(idx * 30.0)
        ET.SubElement(se, "Duration").text = "30.0"

    events = [
        ("Obstructive apnea", "Obstructive apnea|Obstructive Apnea", 180.0, 15.0, "5.0"),
        ("Hypopnea", "Hypopnea|Hypopnea", 360.0, 20.0, "3.2"),
        ("Unsure", "Unsure|Unsure", 480.0, 18.0, "5.5"),
        ("Central apnea", "Central apnea|Central Apnea", 600.0, 14.0, "4.0"),
        ("Periodic breathing", "Periodic breathing|Periodic breathing", 660.0, 12.0, None),
    ]
    p_evs = ET.SubElement(p_root, "ScoredEvents")
    for p_name, n_concept, s, d, desat in events:
        pe = ET.SubElement(p_evs, "ScoredEvent")
        ET.SubElement(pe, "Name").text = p_name
        ET.SubElement(pe, "Start").text = str(s)
        ET.SubElement(pe, "Duration").text = str(d)
        if desat is not None:
            ET.SubElement(pe, "Desaturation").text = desat

        ne = ET.SubElement(n_evs, "ScoredEvent")
        ET.SubElement(ne, "EventType").text = "Respiratory|Respiratory"
        ET.SubElement(ne, "EventConcept").text = n_concept
        ET.SubElement(ne, "Start").text = str(s)
        ET.SubElement(ne, "Duration").text = str(d)
        if desat is not None:
            ET.SubElement(ne, "Desaturation").text = desat

    ET.ElementTree(p_root).write(prof_path, encoding="utf-8", xml_declaration=True)
    ET.ElementTree(n_root).write(nsrr_path, encoding="utf-8", xml_declaration=True)
    return prof_path, nsrr_path


def test_model_c_hashes_match_expected() -> None:
    manifest = verify_frozen_model_c_hashes()
    assert manifest["all_match"] is True
    assert set(manifest["artifacts"].keys()) == set(EXPECTED_MODEL_C_HASHES.keys())


def test_dynamic_edf_inventory_handles_reordered_and_missing_channels(tmp_path: Path) -> None:
    n_sec = 120
    spo2 = np.full(n_sec, 97.0)
    hr = np.full(n_sec, 65.0)
    ox = np.zeros(n_sec)

    reordered_edf = tmp_path / "mesa-sleep-0001.edf"
    _write_synthetic_edf(reordered_edf, spo2, hr, ox, reorder_channels=True)
    inv, ch_map = inspect_edf_header(reordered_edf)
    assert inv.header_valid is True
    assert inv.spo2_label == "SpO2"
    assert inv.hr_label == "HR"
    assert inv.oxstatus_label == "OxStatus"
    assert ch_map["SpO2"].index != 0  # Reordered away from index 0
    assert abs(inv.spo2_rate_hz - 1.0) < 1e-6

    # EDF missing HR channel must fail explicitly with deterministic error code
    bad_edf = tmp_path / "mesa-sleep-0002.edf"
    # Build single-channel EDF manually
    hdr_bytes = 256 + 256
    main = (
        f"{'0':<8}{'P':<80}{'R':<80}{'01.01.11':<8}{'22.00.00':<8}"
        f"{hdr_bytes:<8}{'':<44}{60:<8}{1:<8}{1:<4}"
    ).encode("ascii")
    sig = (
        f"{'SpO2':<16}{'Nonin':<80}{'%':<8}{'0':<8}{'100':<8}{'0':<8}{'100':<8}{'None':<80}{'1':<8}{'':<32}"
    ).encode("ascii")
    bad_edf.write_bytes(main + sig + np.full(60, 96, dtype="<i2").tobytes())

    inv_bad, _ = inspect_edf_header(bad_edf)
    assert inv_bad.header_valid is False
    assert "MESA_MISSING_REQUIRED_CHANNEL_HR" in inv_bad.error_codes

    # Absent directory returns clean MESA_ACCESS_NOT_GRANTED status
    absent = scan_mesa_edf_directory(tmp_path / "nonexistent_edfs")
    assert absent["status"] == "MESA_ACCESS_NOT_GRANTED"


def test_profusion_and_nsrr_xml_equivalence_and_unsure_inclusion(tmp_path: Path) -> None:
    prof_path, nsrr_path = _build_matching_xml_pair(tmp_path, n_epochs=24)
    ann_p = parse_mesa_xml(prof_path)
    ann_n = parse_mesa_xml(nsrr_path)

    assert ann_p.category_counts[CAT_OBSTRUCTIVE_APNEA] == 1
    assert ann_p.category_counts[CAT_HYPOPNEA_30_50] == 1
    assert ann_p.category_counts[CAT_HYPOPNEA_GT50_UNSURE] == 1
    comp = compare_profusion_and_nsrr_xml(ann_p, ann_n)
    assert comp["equivalent"] is True
    assert comp["stage_matches"] == 24
    assert comp["unmatched_respiratory_events"] == 0

    wins = build_mesa_windows(ann_p, total_edf_seconds=720)
    # Check window containing Unsure event [480, 498] (say [450, 510]): 18s overlap >= 10s -> positive!
    w_unsure = next(w for w in wins if w.start_sec == 450 and w.end_sec == 510)
    assert w_unsure.target_primary_obstr == 1
    assert w_unsure.target_no_unsure_sensitivity == 0  # Demonstrates drop if Unsure excluded!
    assert w_unsure.target_hypopnea_3pct == 1
    assert w_unsure.target_hypopnea_4pct == 1  # Desaturation == 5.5%

    # Check Hypopnea 30-50% at [360, 380] with Desaturation == 3.2%: >=3% Yes, >=4% No!
    w_hyp3 = next(w for w in wins if w.start_sec == 340 and w.end_sec == 400)
    assert w_hyp3.target_primary_obstr == 1
    assert w_hyp3.target_hypopnea_3pct == 1
    assert w_hyp3.target_hypopnea_4pct == 0


def test_oxstatus_non_destructive_and_signal_preservation(tmp_path: Path) -> None:
    n_sec = 420
    spo2 = np.full(n_sec, 96.0)
    hr = np.full(n_sec, 66.0)
    ox = np.zeros(n_sec)
    ox[100:115] = 1.0
    ox[200:220] = 2.0

    edf_path = tmp_path / "mesa-sleep-0555.edf"
    _write_synthetic_edf(edf_path, spo2, hr, ox)
    prep = read_mesa_1hz_signals(edf_path, subject_id="0555")

    assert np.all(prep.spo2_1hz[200:220] == 96.0)  # Raw valid signals untouched by OxStatus==2!
    assert prep.oxstatus_audit.poor_2_count == 20
    assert prep.oxstatus_audit.marginal_1_count == 15

    masked = prep.make_oxstatus_masked_branch(mask_marginal=False)
    assert np.all(np.isnan(masked.spo2_1hz[200:220]))
    assert np.all(masked.spo2_1hz[100:115] == 96.0)
    assert np.all(prep.spo2_1hz[200:220] == 96.0)  # Original unaffected


def test_pre_registered_exception_policy_decisions() -> None:
    # 1738 & 6476 excluded from primary even when files look healthy, included in sensitivity
    d1738 = evaluate_recording_policy("mesa-sleep-1738", True, [], 28800.0, 0, True, [], 28800.0, 500)
    assert d1738.decision == "EXCLUDE_PRIMARY_SENSITIVITY"
    assert d1738.exclude_from_primary is True
    assert d1738.include_in_sensitivity is True

    d6476 = evaluate_recording_policy("6476", True, [], 28800.0, 0, True, [], 28800.0, 500)
    assert d6476.decision == "EXCLUDE_PRIMARY_SENSITIVITY"

    # 0718, 1013, 2934 retained when alignment & integrity pass, excluded if alignment fails
    d0718_ok = evaluate_recording_policy("0718", True, [], 28800.0, 0, True, [], 28800.0, 500)
    assert d0718_ok.decision == "INCLUDE_PRIMARY"

    d1013_bad = evaluate_recording_policy("1013", True, [], 28800.0, 0, True, [], 28000.0, 500)
    assert d1013_bad.decision == "EXCLUDE_UNUSABLE"
    assert "MESA_ERR_ALIGNMENT_MISMATCH" in d1013_bad.audit_codes


def test_baseline_parity_and_dry_run_runner(tmp_path: Path) -> None:
    rng = np.random.default_rng(7)
    spo2_360 = 96.0 + rng.normal(0.0, 0.5, size=360)
    spo2_360[120:124] = np.nan
    fast_b = _fast_exact_rolling_baseline_slice(spo2_360)

    sb = StreamingRollingBaseline(300, 90.0, 240, 5, 60)
    slow_vals = [sb.update(None if np.isnan(x) else float(x)) for x in spo2_360]
    for i in range(300, 360):
        assert np.isclose(fast_b[i], slow_vals[i], atol=0.0, rtol=0.0, equal_nan=True)

    # Verify dry-run CLI execution cleanly writes manifests and marks mesa_access_granted=False
    ev_dir = tmp_path / "evidence"
    payload = run_dry_run_verification(mesa_root=tmp_path / "absent_mesa", evidence_dir=ev_dir)
    assert payload["dry_run_only"] is True
    assert payload["mesa_access_granted"] is False
    assert payload["model_c_hash_verification"]["all_match"] is True
    assert payload["synthetic_fixture_validation"]["feature_16_columns_present"] is True
    assert (ev_dir / "dry_run_readiness.json").exists()

    # Non-dry-run without MESA files refuses cleanly with exit code 2
    rc = runner_main(["--mesa-root", str(tmp_path / "absent_mesa"), "--output-dir", str(ev_dir)])
    assert rc == 2
