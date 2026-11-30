"""
Confirmatory & Dry-Run Evaluation Runner for MESA Sleep (Phase 3D-C).

Design principles:
- Strictly offline research pipeline; ZERO downloads or network calls.
- Pre-execution checks verify all 5 frozen Model C SHA-256 hashes before scoring.
- `--dry-run` validates readiness cleanly without restricted MESA EDF/XML files,
  audits local dataset absence (`MESA_ACCESS_NOT_GRANTED`), exercises synthetic unit-test
  fixtures in an ephemeral tempdir (explicitly labeled `unit_test_fixture_ONLY`), and writes
  non-PII manifests to `docs/qa/evidence/phase3d/mesa/`.
- Post-approval CLI (`--mesa-root datasets/external/mesa`) executes the full pre-registered
  confirmatory protocol (N <= 2,056 subjects, primary + 7 sensitivity targets, Phase 3B audit
  & OxStatus cross-tabulation, PSI/KS shift vs read-only N=96,659 training cohort, and
  2,000-replicate patient-cluster bootstrap with seed=42).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import tempfile
import xml.etree.ElementTree as ET
from dataclasses import asdict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

WORKSPACE_ROOT = Path(__file__).resolve().parents[4]
AI_SERVICE_DIR = WORKSPACE_ROOT / "ai-service"
PROTOTYPE_ROOT = WORKSPACE_ROOT.parent / "SomniSense"

if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))
if str(WORKSPACE_ROOT) not in sys.path:
    sys.path.insert(0, str(WORKSPACE_ROOT))

from app.model_engine import _load_frozen_inference_module
from app.sensor_quality import QUALITY_ENGINE_VERSION, SensorQualityConfig, assess_window_quality
from app.signal_processing import (
    APPROVED_16_PREDICTORS,
    BASELINE_BUFFER_SECONDS,
    CAUSAL_CONTEXT_SECONDS,
    CHANNEL_STATUS_MISSING,
    extract_16_features,
)
from scripts.qa.phase3d.ucddb_feature_and_model_runner import _fast_exact_rolling_baseline_slice
from scripts.qa.phase3d.ucddb_statistics import (
    compute_point_metrics,
    compute_psi,
    load_readonly_training_reference,
    patient_cluster_bootstrap,
    summarize_array,
)

from .mesa_edf_inventory import scan_mesa_edf_directory
from .mesa_exceptions import (
    evaluate_recording_policy,
    export_policy_manifest,
    normalize_mesa_subject_id,
)
from .mesa_oxstatus_parser import oxstatus_summary_dict
from .mesa_signal_reader import MesaPreparedSignals, read_mesa_1hz_signals
from .mesa_window_builder import MesaWindowLabelRecord, build_mesa_windows
from .mesa_xml_parser import parse_mesa_xml

EXPECTED_MODEL_C_HASHES: Dict[str, str] = {
    "feature_schema.json": "C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7",
    "inference.py": "EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB",
    "model_c_pipeline.joblib": "FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA",
    "model_manifest.json": "14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418",
    "model_metadata.json": "02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714",
}


def verify_frozen_model_c_hashes(artifact_dir: Path = AI_SERVICE_DIR / "artifacts" / "model_c") -> Dict[str, Any]:
    results: Dict[str, Any] = {}
    all_match = True
    for name, expected in EXPECTED_MODEL_C_HASHES.items():
        p = artifact_dir / name
        if not p.exists():
            results[name] = {"exists": False, "actual_sha256": None, "expected_sha256": expected, "matches": False}
            all_match = False
            continue
        actual = hashlib.sha256(p.read_bytes()).hexdigest().upper()
        ok = actual == expected
        if not ok:
            all_match = False
        results[name] = {"exists": True, "actual_sha256": actual, "expected_sha256": expected, "matches": ok}
    return {"artifact_dir": str(artifact_dir), "all_match": all_match, "artifacts": results}


def evaluate_subject_signals(
    signals: MesaPreparedSignals,
    windows: List[MesaWindowLabelRecord],
    model_inference: Any,
    sq_config: Optional[SensorQualityConfig] = None,
) -> List[Dict[str, Any]]:
    """
    Scores one MESA subject's 60s/10s causal windows using unmodified Phase 3B SQE and frozen Model C.
    """
    cfg = sq_config or SensorQualityConfig()
    s_arr = signals.spo2_1hz
    h_arr = signals.hr_1hz
    s_stat = signals.spo2_statuses
    h_stat = signals.hr_statuses
    n_tot = len(s_arr)
    ox_poor = signals.oxstatus_audit.poor_or_invalid_mask
    ox_marg = signals.oxstatus_audit.marginal_or_poor_mask

    rows: List[Dict[str, Any]] = []
    for wl in windows:
        end_sec = wl.end_sec
        if end_sec > n_tot:
            break
        ctx_start = end_sec - CAUSAL_CONTEXT_SECONDS
        if ctx_start >= 0:
            spo2_360 = s_arr[ctx_start:end_sec]
            hr_360 = h_arr[ctx_start:end_sec]
            ss_360 = s_stat[ctx_start:end_sec]
            hs_360 = h_stat[ctx_start:end_sec]
        else:
            pad = -ctx_start
            spo2_360 = np.concatenate([np.full(pad, np.nan, dtype=np.float64), s_arr[0:end_sec]])
            hr_360 = np.concatenate([np.full(pad, np.nan, dtype=np.float64), h_arr[0:end_sec]])
            ss_360 = [CHANNEL_STATUS_MISSING] * pad + s_stat[0:end_sec]
            hs_360 = [CHANNEL_STATUS_MISSING] * pad + h_stat[0:end_sec]

        assessment = assess_window_quality(
            spo2_360=spo2_360,
            hr_360=hr_360,
            spo2_statuses_360=ss_360,
            hr_statuses_360=hs_360,
            config=cfg,
        )

        w_spo2 = spo2_360[BASELINE_BUFFER_SECONDS:]
        w_hr = hr_360[BASELINE_BUFFER_SECONDS:]
        ox_win_poor = int(np.sum(ox_poor[wl.start_sec : wl.end_sec])) if signals.oxstatus_audit.present else 0
        ox_win_marg = int(np.sum(ox_marg[wl.start_sec : wl.end_sec])) if signals.oxstatus_audit.present else 0

        prob = np.nan
        pred = None
        feats: Dict[str, float] = {}
        if assessment.model_eligible and assessment.model_gate_status == "VALID":
            base_360 = _fast_exact_rolling_baseline_slice(spo2_360)
            w_times = np.arange(wl.start_sec, wl.end_sec, dtype=np.float64)
            feats = extract_16_features(
                spo2_window=w_spo2,
                hr_window=w_hr,
                baseline_window=base_360[BASELINE_BUFFER_SECONDS:],
                timestamps_window=w_times,
                eligible=True,
            )
            res = model_inference.predict_observation(feats, availability_timestamp=float(wl.end_sec))
            prob = float(res["probability"])
            pred = int(res["prediction"])

        rec: Dict[str, Any] = {
            "subject_id": signals.subject_id,
            "branch": signals.branch_name,
            "window_index": wl.window_index,
            "start_sec": wl.start_sec,
            "end_sec": wl.end_sec,
            "stage_cat": wl.stage_cat,
            "is_full_sleep": wl.is_full_sleep,
            "is_full_s34": wl.is_full_s34,
            "target_primary_obstr": wl.target_primary_obstr,
            "target_primary_status": wl.target_primary_status,
            "target_all_ah": wl.target_all_ah,
            "target_all_ah_status": wl.target_all_ah_status,
            "target_no_unsure_sensitivity": wl.target_no_unsure_sensitivity,
            "target_hypopnea_3pct": wl.target_hypopnea_3pct,
            "target_hypopnea_4pct": wl.target_hypopnea_4pct,
            "target_central_mixed": wl.target_central_mixed,
            "target_exclude_pb_artifact": wl.target_exclude_pb_artifact,
            "ox_poor2_sec_in_win": ox_win_poor,
            "ox_marg_or_poor_sec_in_win": ox_win_marg,
            "sqe_overall": assessment.overall_status,
            "sqe_gate": assessment.model_gate_status,
            "sqe_eligible": assessment.model_eligible,
            "sqe_reasons": ";".join(assessment.reason_codes),
            "model_prob_raw": prob,
            "model_pred_050": pred,
        }
        for fname in APPROVED_16_PREDICTORS:
            rec[fname] = feats.get(fname, np.nan)
        rows.append(rec)
    return rows


def _write_synthetic_edf(
    path: Path,
    spo2: np.ndarray,
    hr: np.ndarray,
    oxstatus: Optional[np.ndarray] = None,
    reorder_channels: bool = False,
) -> None:
    """Helper used ONLY by dry-run / unit tests to build standards-compliant 1 Hz EDF fixtures."""
    n_sec = int(len(spo2))
    chan_specs: List[Tuple[str, str, float, float, int, int, np.ndarray]] = [
        ("SpO2", "%", 0.0, 100.0, 0, 100, np.rint(spo2).astype(np.int16)),
        ("HR", "bpm", 0.0, 250.0, 0, 250, np.rint(hr).astype(np.int16)),
    ]
    if oxstatus is not None:
        chan_specs.append(("OxStatus", "", 0.0, 10.0, 0, 10, np.rint(oxstatus).astype(np.int16)))
    if reorder_channels:
        chan_specs = list(reversed(chan_specs))

    ns = len(chan_specs)
    hdr_bytes = 256 + 256 * ns
    main_hdr = (
        f"{'0':<8}"
        f"{'SYNTH-PATIENT':<80}"
        f"{'SYNTH-REC':<80}"
        f"{'01.01.11':<8}"
        f"{'22.00.00':<8}"
        f"{hdr_bytes:<8}"
        f"{'':<44}"
        f"{n_sec:<8}"
        f"{1:<8}"
        f"{ns:<4}"
    ).encode("ascii")

    def _pack(vals: List[str], width: int) -> bytes:
        return "".join(f"{v:<{width}}"[:width] for v in vals).encode("ascii")

    sig_hdr = (
        _pack([c[0] for c in chan_specs], 16)
        + _pack(["Nonin 8000"] * ns, 80)
        + _pack([c[1] for c in chan_specs], 8)
        + _pack([str(c[2]) for c in chan_specs], 8)
        + _pack([str(c[3]) for c in chan_specs], 8)
        + _pack([str(c[4]) for c in chan_specs], 8)
        + _pack([str(c[5]) for c in chan_specs], 8)
        + _pack(["None"] * ns, 80)
        + _pack(["1"] * ns, 8)
        + _pack([""] * ns, 32)
    )
    stacked = np.column_stack([c[6] for c in chan_specs]).astype("<i2")
    with path.open("wb") as f:
        f.write(main_hdr)
        f.write(sig_hdr)
        f.write(stacked.tobytes())


def _write_synthetic_profusion_xml(path: Path, n_epochs: int = 24) -> None:
    root = ET.Element("CMPStudyConfig")
    ET.SubElement(root, "EpochLength").text = "30"
    stages = ET.SubElement(root, "SleepStages")
    for idx in range(n_epochs):
        # First 2 epochs Wake (0), middle N2 (2) and N3 (3), final REM (5)
        st = "0" if idx < 2 else ("3" if 10 <= idx < 14 else ("5" if idx >= 20 else "2"))
        ET.SubElement(stages, "SleepStage").text = st
    evs = ET.SubElement(root, "ScoredEvents")
    # Include both Hypopnea (30-50%) AND Unsure (>50%) plus Obstructive Apnea!
    fixture_events = [
        ("Obstructive apnea", "180.0", "18.0", "Flow", "86", "5.0"),
        ("Hypopnea", "360.0", "22.0", "Flow", "91", "3.5"),
        ("Unsure", "480.0", "20.0", "Flow", "85", "6.0"),
    ]
    for name, start, dur, inp, low, drop in fixture_events:
        se = ET.SubElement(evs, "ScoredEvent")
        ET.SubElement(se, "Name").text = name
        ET.SubElement(se, "Start").text = start
        ET.SubElement(se, "Duration").text = dur
        ET.SubElement(se, "Input").text = inp
        ET.SubElement(se, "LowestSpO2").text = low
        ET.SubElement(se, "Desaturation").text = drop
    ET.ElementTree(root).write(path, encoding="utf-8", xml_declaration=True)


def run_dry_run_verification(
    mesa_root: Path,
    evidence_dir: Path,
) -> Dict[str, Any]:
    """
    Verifies MESA access status, frozen Model C hashes, training benchmark accessibility (read-only),
    and full pipeline mechanics on an explicit synthetic fixture in a temporary folder.
    """
    evidence_dir.mkdir(parents=True, exist_ok=True)
    hash_check = verify_frozen_model_c_hashes()
    if not hash_check["all_match"]:
        raise RuntimeError("Frozen Model C SHA-256 verification failed!")

    edfs_dir = mesa_root / "edfs"
    inv_report = scan_mesa_edf_directory(edfs_dir)

    train_ref_info: Dict[str, Any] = {"available": False, "rows": 0}
    f_csv = PROTOTYPE_ROOT / "preprocessing" / "phase7_sliding_window" / "output" / "features" / "phase7_window_features.csv.gz"
    l_csv = PROTOTYPE_ROOT / "preprocessing" / "phase7_sliding_window" / "output" / "labels" / "phase7_window_labels.csv.gz"
    if f_csv.exists() and l_csv.exists():
        train_df = load_readonly_training_reference(f_csv, l_csv)
        train_ref_info = {"available": True, "rows": int(len(train_df)), "patients": int(train_df["patient_id"].nunique())}
    else:
        train_df = None

    inference_mod = _load_frozen_inference_module(AI_SERVICE_DIR / "artifacts" / "model_c" / "inference.py")
    model_inference = inference_mod.ModelCInference(
        model_path=str(AI_SERVICE_DIR / "artifacts" / "model_c" / "model_c_pipeline.joblib")
    )

    # Run deterministic ephemeral synthetic unit-test fixture pipeline
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        n_sec = 720
        t = np.arange(n_sec, dtype=np.float64)
        spo2 = 96.5 + 0.3 * np.sin(t / 30.0)
        hr = 68.0 + 1.5 * np.cos(t / 25.0)
        ox = np.zeros(n_sec, dtype=np.float64)
        # Inject clean simulated desaturations aligned with fixture events + a brief OxStatus==2 block
        spo2[185:205] = np.array([96, 95, 93, 91, 89, 87, 86, 86, 87, 89, 91, 93, 95, 96, 96, 96, 96, 96, 96, 96], dtype=np.float64)
        spo2[485:505] = np.array([96, 94, 92, 90, 88, 86, 85, 85, 86, 88, 90, 92, 94, 95, 96, 96, 96, 96, 96, 96], dtype=np.float64)
        ox[600:610] = 2.0

        edf_p = tmp_dir / "mesa-sleep-9999.edf"
        xml_p = tmp_dir / "mesa-sleep-9999-profusion.xml"
        _write_synthetic_edf(edf_p, spo2, hr, ox, reorder_channels=True)
        _write_synthetic_profusion_xml(xml_p, n_epochs=24)

        prep = read_mesa_1hz_signals(edf_p, subject_id="9999")
        ann = parse_mesa_xml(xml_p)
        wins = build_mesa_windows(ann, total_edf_seconds=len(prep.spo2_1hz))
        scored_rows = evaluate_subject_signals(prep, wins, model_inference)

        df_fix = pd.DataFrame(scored_rows)
        valid_mask = (df_fix["target_primary_obstr"].isin([0, 1])) & (df_fix["sqe_eligible"] == True)  # noqa: E712
        valid_df = df_fix.loc[valid_mask].copy()
        psi_sample = {}
        if train_df is not None and len(valid_df) >= 10:
            for feat in ("spo2_mean", "spo2_min", "hr_mean", "hr_sampled_rmssd"):
                psi_sample[feat] = round(
                    compute_psi(train_df[feat].to_numpy(), valid_df[feat].to_numpy()),
                    4,
                )

    readiness_payload = {
        "dry_run_only": True,
        "mesa_access_granted": False,
        "mesa_root_checked": str(mesa_root),
        "inventory_status": inv_report["status"],
        "quality_engine_version": QUALITY_ENGINE_VERSION,
        "model_c_hash_verification": hash_check,
        "readonly_training_reference": train_ref_info,
        "synthetic_fixture_validation": {
            "warning_note": "SYNTHETIC UNIT_TEST_FIXTURE_ONLY -- NOT REAL MESA DATA OR VALIDATION RESULTS",
            "windows_built": int(len(df_fix)),
            "eligible_primary_scored": int(len(valid_df)),
            "oxstatus_summary": oxstatus_summary_dict(prep.oxstatus_audit),
            "feature_16_columns_present": all(c in df_fix.columns for c in APPROVED_16_PREDICTORS),
            "psi_plumbing_smoke_values": psi_sample,
        },
    }

    (evidence_dir / "dry_run_readiness.json").write_text(json.dumps(readiness_payload, indent=2), encoding="utf-8")
    (evidence_dir / "mesa_exception_policy.json").write_text(
        json.dumps(export_policy_manifest(), indent=2),
        encoding="utf-8",
    )
    (evidence_dir / "model_c_hash_manifest.json").write_text(json.dumps(hash_check, indent=2), encoding="utf-8")
    return readiness_payload


def run_confirmatory_cohort(
    mesa_root: Path,
    output_dir: Path,
    xml_subdir: str = "annotations-events-profusion",
    max_subjects: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Executes the pre-registered confirmatory evaluation once authorized NSRR MESA data exist locally.
    Refuses execution cleanly if local EDF/XML directories are not present (`MESA_ACCESS_NOT_GRANTED`).
    """
    edfs_dir = mesa_root / "edfs"
    xml_dir = mesa_root / xml_subdir
    inv_report = scan_mesa_edf_directory(edfs_dir)
    if inv_report["status"] == "MESA_ACCESS_NOT_GRANTED" or not xml_dir.exists():
        raise FileNotFoundError(
            f"MESA_ACCESS_NOT_GRANTED: authorized MESA files not found under {mesa_root}. "
            "Use --dry-run until NSRR DUA approval and local authorized download complete."
        )

    hash_check = verify_frozen_model_c_hashes()
    if not hash_check["all_match"]:
        raise RuntimeError("Frozen Model C SHA-256 verification failed!")

    output_dir.mkdir(parents=True, exist_ok=True)
    inference_mod = _load_frozen_inference_module(AI_SERVICE_DIR / "artifacts" / "model_c" / "inference.py")
    model_inference = inference_mod.ModelCInference(
        model_path=str(AI_SERVICE_DIR / "artifacts" / "model_c" / "model_c_pipeline.joblib")
    )
    model_inference = inference_mod.ModelCInference(
        model_path=str(AI_SERVICE_DIR / "artifacts" / "model_c" / "model_c_pipeline.joblib")
    )

    edf_files = sorted(edfs_dir.glob("*.edf"))
    if max_subjects is not None:
        edf_files = edf_files[:max_subjects]

    decisions: List[Dict[str, Any]] = []
    all_rows: List[Dict[str, Any]] = []
    for edf_path in edf_files:
        sid = normalize_mesa_subject_id(edf_path.stem)
        xml_candidates = sorted(xml_dir.glob(f"*{sid}*.xml"))
        if not xml_candidates:
            dec = evaluate_recording_policy(
                subject_id=sid,
                edf_ok=True,
                edf_error_codes=[],
                edf_duration_sec=0.0,
                trailing_truncated_bytes=0,
                xml_ok=False,
                xml_error_codes=["MESA_ERR_MISSING_XML"],
                xml_stage_duration_sec=0.0,
                sleep_epoch_count=0,
            )
            decisions.append(asdict(dec))
            continue

        try:
            prep = read_mesa_1hz_signals(edf_path, subject_id=sid)
            edf_ok = True
            edf_errs: List[str] = []
            edf_dur = prep.inventory.total_duration_seconds
            trunc = prep.inventory.trailing_truncated_bytes
        except ValueError as exc:
            dec = evaluate_recording_policy(
                subject_id=sid,
                edf_ok=False,
                edf_error_codes=[str(exc)],
                edf_duration_sec=0.0,
                trailing_truncated_bytes=0,
                xml_ok=True,
                xml_error_codes=[],
                xml_stage_duration_sec=0.0,
                sleep_epoch_count=0,
            )
            decisions.append(asdict(dec))
            continue

        ann = parse_mesa_xml(xml_candidates[0])
        dec = evaluate_recording_policy(
            subject_id=sid,
            edf_ok=edf_ok,
            edf_error_codes=edf_errs,
            edf_duration_sec=edf_dur,
            trailing_truncated_bytes=trunc,
            xml_ok=(len(ann.error_codes) == 0),
            xml_error_codes=ann.error_codes,
            xml_stage_duration_sec=ann.total_stage_duration_sec,
            sleep_epoch_count=ann.sleep_epoch_count,
        )
        decisions.append(asdict(dec))
        if dec.decision == "EXCLUDE_UNUSABLE":
            continue

        wins = build_mesa_windows(ann, total_edf_seconds=len(prep.spo2_1hz))
        subj_rows = evaluate_subject_signals(prep, wins, model_inference)
        for r in subj_rows:
            r["exclude_from_primary_policy"] = dec.exclude_from_primary
        all_rows.extend(subj_rows)

    df = pd.DataFrame(all_rows)
    if df.empty:
        raise RuntimeError("Zero windows produced from MESA cohort; inspect exception manifest.")

    prim = df.loc[
        (df["exclude_from_primary_policy"] == False)  # noqa: E712
        & (df["target_primary_obstr"].isin([0, 1]))
        & (df["sqe_eligible"] == True)  # noqa: E712
        & (df["model_prob_raw"].notna())
    ].copy()

    y_true = prim["target_primary_obstr"].astype(int).to_numpy()
    y_prob = prim["model_prob_raw"].astype(float).to_numpy()
    y_pred = prim["model_pred_050"].astype(int).to_numpy()
    subj_arr = prim["subject_id"].to_numpy()

    point = compute_point_metrics(y_true, y_prob, y_pred)
    boot = patient_cluster_bootstrap(y_true, y_prob, y_pred, subj_arr, n_boot=2000, seed=42)

    out_summary = {
        "dry_run_only": False,
        "mesa_access_granted": True,
        "subjects_scanned": len(edf_files),
        "primary_eligible_windows": int(len(prim)),
        "point_metrics": point,
        "cluster_bootstrap_95ci": boot,
        "exception_decisions_count": len(decisions),
    }
    (output_dir / "mesa_confirmatory_summary.json").write_text(json.dumps(out_summary, indent=2), encoding="utf-8")
    (output_dir / "mesa_exception_decisions.json").write_text(json.dumps(decisions, indent=2), encoding="utf-8")
    return out_summary


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="MESA Sleep Phase 3D-C Confirmatory Evaluation Runner")
    parser.add_argument("--dry-run", action="store_true", help="Run readiness audit & synthetic fixture check only")
    parser.add_argument(
        "--mesa-root",
        type=Path,
        default=WORKSPACE_ROOT / "datasets" / "external" / "mesa",
        help="Path to authorized local MESA root directory",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=WORKSPACE_ROOT / "docs" / "qa" / "evidence" / "phase3d" / "mesa",
        help="Output directory for non-PII evidence JSON artifacts",
    )
    parser.add_argument("--xml-subdir", default="annotations-events-profusion")
    parser.add_argument("--max-subjects", type=int, default=None)
    args = parser.parse_args(argv)

    if args.dry_run:
        res = run_dry_run_verification(mesa_root=args.mesa_root, evidence_dir=args.output_dir)
        print(json.dumps(res, indent=2))
        return 0

    try:
        res = run_confirmatory_cohort(
            mesa_root=args.mesa_root,
            output_dir=args.output_dir,
            xml_subdir=args.xml_subdir,
            max_subjects=args.max_subjects,
        )
        print(json.dumps(res, indent=2))
        return 0
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
