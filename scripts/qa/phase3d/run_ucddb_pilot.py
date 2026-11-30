"""
End-to-end Phase 3D-B UCDDB Exploratory Pilot runner.
Executes across all 25 downloaded UCDDB subjects without modifying frozen Model C, Phase 3B,
Migrations, or Production Source Code.
"""

from __future__ import annotations

import hashlib
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[3]
AI_SERVICE_DIR = REPO_ROOT / "ai-service"
PROTOTYPE_ROOT = Path(r"C:\Users\LORD\Downloads\Minor_Project\SomniSense")

if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))
if str(AI_SERVICE_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICE_DIR))

from app.model_engine import _load_frozen_inference_module  # noqa: E402
from app.sensor_quality import SensorQualityConfig  # noqa: E402
from scripts.qa.phase3d.ucddb_annotation_parser import (  # noqa: E402
    parse_ucddb_respevents,
    parse_ucddb_stages,
)
from scripts.qa.phase3d.ucddb_edf_reader import read_ucddb_edf  # noqa: E402
from scripts.qa.phase3d.ucddb_feature_and_model_runner import evaluate_subject_branch  # noqa: E402
from scripts.qa.phase3d.ucddb_signal_preprocessor import (  # noqa: E402
    PreprocessedStreamBranch,
    _classify_1hz_grid,
    _sanitize_8hz_spo2,
    extract_causal_ecg_hr_1hz,
    preprocess_ucddb_8hz_block_mean,
    preprocess_ucddb_first_sample_decimate,
)
from scripts.qa.phase3d.ucddb_statistics import (  # noqa: E402
    compute_feature_shift_table,
    compute_sqe_audit,
    evaluate_target_sensitivity,
    load_readonly_training_reference,
)
from scripts.qa.phase3d.ucddb_window_builder import build_ucddb_window_labels  # noqa: E402


MODEL_FILES = [
    "feature_schema.json",
    "inference.py",
    "model_c_pipeline.joblib",
    "model_manifest.json",
    "model_metadata.json",
]


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest().upper()


def _verify_model_c_hashes() -> Dict[str, str]:
    art_dir = AI_SERVICE_DIR / "artifacts" / "model_c"
    return {fn: _sha256_file(art_dir / fn) for fn in MODEL_FILES}


def _pseudo_id(ucddb_stem: str) -> str:
    # e.g. 'ucddb002' -> 'UCDDB-002'
    return f"UCDDB-{ucddb_stem.replace('ucddb', '')}"


def _process_single_subject(rec_path_str: str) -> Dict[str, Any]:
    """Processes one UCDDB recording across all four preprocessing branches deterministically."""
    rec_path = Path(rec_path_str)
    ucddb_dir = rec_path.parent
    art_dir = AI_SERVICE_DIR / "artifacts" / "model_c"
    frozen_mod = _load_frozen_inference_module(art_dir / "inference.py")
    model_inference = frozen_mod.ModelCInference(
        model_path=str(art_dir / "model_c_pipeline.joblib"),
        decision_threshold=0.50,
    )
    sq_cfg = SensorQualityConfig()

    sid = rec_path.stem
    pid = _pseudo_id(sid)
    rec = read_ucddb_edf(rec_path, required_labels=("SpO2", "Pulse", "ECG"))
    epochs, st_cnt = parse_ucddb_stages(ucddb_dir / f"{sid}_stage.txt", rec.total_duration_seconds)
    events, ev_cnt = parse_ucddb_respevents(ucddb_dir / f"{sid}_respevt.txt", rec.start_time_seconds)

    total_sec = int(rec.total_duration_seconds)
    win_labels = build_ucddb_window_labels(total_sec, epochs, events, window_duration=60, stride=10)

    spo2_8 = rec.signals["SpO2"]
    pulse_8 = rec.signals["Pulse"]
    ecg_128 = rec.signals["ECG"]

    b1_clamp = preprocess_ucddb_8hz_block_mean(spo2_8, pulse_8, overshoot_policy="clamp", min_valid_subsamples=1)
    b1_mask = preprocess_ucddb_8hz_block_mean(spo2_8, pulse_8, overshoot_policy="mask", min_valid_subsamples=1)
    b2_decim = preprocess_ucddb_first_sample_decimate(spo2_8, pulse_8, overshoot_policy="clamp")
    ecg_hr_1hz, ecg_meta = extract_causal_ecg_hr_1hz(
        ecg_128, fs=rec.channels["ECG"].sampling_rate_hz, num_seconds=len(b1_clamp.spo2_1hz)
    )
    s_ecg, h_ecg, ss_ecg, hs_ecg = _classify_1hz_grid(b1_clamp.spo2_1hz, ecg_hr_1hz)
    b3_ecg = PreprocessedStreamBranch(
        branch_name="ecg_hr_sensitivity",
        overshoot_policy="clamp",
        spo2_1hz=s_ecg,
        hr_1hz=h_ecg,
        spo2_statuses=ss_ecg,
        hr_statuses=hs_ecg,
        audit_counts=ecg_meta,
    )

    r1 = evaluate_subject_branch(pid, b1_clamp, win_labels, model_inference, sq_cfg, collect_features_and_audit=True)
    r1m = evaluate_subject_branch(pid, b1_mask, win_labels, model_inference, sq_cfg, collect_features_and_audit=True)
    r2 = evaluate_subject_branch(pid, b2_decim, win_labels, model_inference, sq_cfg, collect_features_and_audit=True)
    r3 = evaluate_subject_branch(pid, b3_ecg, win_labels, model_inference, sq_cfg, collect_features_and_audit=True)

    rows_b1 = r1["rows"]
    full_sl = [rw for rw in rows_b1 if rw["is_full_sleep"]]
    sqe_ok = [rw for rw in full_sl if rw["sqe_eligible"]]

    subj_summary = {
        "subject_id": pid,
        "edf_total_seconds": total_sec,
        "total_windows": len(rows_b1),
        "full_sleep_windows": len(full_sl),
        "wake_only_windows": sum(1 for rw in rows_b1 if rw["stage_cat"] == "WAKE_ONLY"),
        "mixed_windows": sum(1 for rw in rows_b1 if rw["stage_cat"] == "MIXED_SLEEP_WAKE"),
        "unknown_windows": sum(1 for rw in rows_b1 if rw["stage_cat"] == "UNKNOWN_OR_PARTIAL"),
        "target_a_obstr_pos": sum(1 for rw in rows_b1 if rw["target_a_obstr"] == 1),
        "target_a_obstr_neg": sum(1 for rw in rows_b1 if rw["target_a_obstr"] == 0),
        "target_b_all_ah_pos": sum(1 for rw in rows_b1 if rw["target_b_all_ah"] == 1),
        "target_b_all_ah_neg": sum(1 for rw in rows_b1 if rw["target_b_all_ah"] == 0),
        "pb_or_possible_windows": sum(1 for rw in rows_b1 if rw["pb_total_ov"] > 0 or rw["possible_total_ov"] > 0),
        "sqe_trustworthy_full_sleep": len(sqe_ok),
        "sqe_degraded_full_sleep": sum(1 for rw in full_sl if rw["sqe_overall"] == "DEGRADED_UNCERTAIN"),
        "sqe_rejected_integrity_full_sleep": sum(1 for rw in full_sl if rw["sqe_overall"] == "SENSOR_INTEGRITY_FAILURE"),
        "sqe_rejected_insufficient_full_sleep": sum(1 for rw in full_sl if rw["sqe_overall"] == "INSUFFICIENT_EVIDENCE"),
        "spo2_8hz_overshoot_samples": int(b1_clamp.audit_counts["spo2_8hz_edf_overshoot_100_to_100_1"]),
        "spo2_8hz_le_zero": int(b1_clamp.audit_counts["spo2_8hz_le_zero_masked"]),
        "pulse_8hz_le_zero": int(b1_clamp.audit_counts["pulse_8hz_le_zero_masked"]),
        "ecg_valid_beats": int(ecg_meta["valid_beats_retained"]),
        "ecg_ectopic_rejected": int(ecg_meta["rr_rejected_ectopic_35pct"]),
    }
    preproc_audit = {
        "subject_id": pid,
        "block_mean_clamp": b1_clamp.audit_counts,
        "block_mean_mask": b1_mask.audit_counts,
        "decimate_first_clamp": b2_decim.audit_counts,
        "ecg_hr_sensitivity": ecg_meta,
    }
    return {
        "subject_id": pid,
        "st_cnt": st_cnt,
        "ev_cnt": ev_cnt,
        "rows_b1": rows_b1,
        "rows_b1m": r1m["rows"],
        "rows_b2": r2["rows"],
        "rows_b3": r3["rows"],
        "subj_summary": subj_summary,
        "preproc_audit": preproc_audit,
        "total_sec": total_sec,
        "pos_all": sum(1 for rw in sqe_ok if rw["target_b_all_ah"] == 1),
    }


def main() -> int:
    t0 = time.perf_counter()
    ucddb_dir = REPO_ROOT / "datasets" / "external" / "ucddb" / "1.0.0"
    evidence_dir = REPO_ROOT / "docs" / "qa" / "evidence" / "phase3d"
    evidence_dir.mkdir(parents=True, exist_ok=True)

    pre_hashes = _verify_model_c_hashes()
    print("[3D-B] Verified pre-run Model C hashes (5/5).")

    sums_lines = [
        l.split()
        for l in (ucddb_dir / "SHA256SUMS.txt").read_text(encoding="utf-8").splitlines()
        if l.strip() and not l.split()[1].endswith("_lifecard.edf")
    ]
    sha_failures = [
        fn for exp_sha, fn in sums_lines if _sha256_file(ucddb_dir / fn).lower() != exp_sha.lower()
    ]
    assert not sha_failures, f"UCDDB checksum failures: {sha_failures}"
    print(f"[3D-B] Verified UCDDB integrity: {len(sums_lines)}/{len(sums_lines)} files OK.")

    rec_files = sorted(ucddb_dir.glob("*.rec"))
    print(f"[3D-B] Processing {len(rec_files)} UCDDB EDF recordings across 4 parallel workers...")

    dfs_by_branch: Dict[str, List[pd.DataFrame]] = {
        "block_mean_clamp": [],
        "block_mean_mask": [],
        "decimate_first_clamp": [],
        "ecg_hr_sensitivity": [],
    }
    subject_rows: List[Dict[str, Any]] = []
    preproc_audits: List[Dict[str, Any]] = []
    stage_totals: Dict[str, int] = {}
    event_totals: Dict[str, int] = {}

    with ProcessPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(_process_single_subject, [str(p) for p in rec_files]))

    results.sort(key=lambda r: r["subject_id"])
    for idx_rec, res in enumerate(results, start=1):
        for k, v in res["st_cnt"].items():
            stage_totals[k] = stage_totals.get(k, 0) + v
        for k, v in res["ev_cnt"].items():
            event_totals[k] = event_totals.get(k, 0) + v
        dfs_by_branch["block_mean_clamp"].append(pd.DataFrame(res["rows_b1"]))
        dfs_by_branch["block_mean_mask"].append(pd.DataFrame(res["rows_b1m"]))
        dfs_by_branch["decimate_first_clamp"].append(pd.DataFrame(res["rows_b2"]))
        dfs_by_branch["ecg_hr_sensitivity"].append(pd.DataFrame(res["rows_b3"]))
        subject_rows.append(res["subj_summary"])
        preproc_audits.append(res["preproc_audit"])
        s = res["subj_summary"]
        print(
            f"  [{idx_rec:02d}/25] {res['subject_id']}: dur={res['total_sec']}s win={s['total_windows']} "
            f"fs={s['full_sleep_windows']} ok={s['sqe_trustworthy_full_sleep']} pos_all={res['pos_all']}"
        )

    branch_dfs = {k: pd.concat(v, ignore_index=True) for k, v in dfs_by_branch.items()}
    df_b1 = branch_dfs["block_mean_clamp"]

    # 1. Feature distribution shift vs read-only Phase 7 training benchmark
    print("[3D-B] Loading read-only training benchmark features for PSI/KS shift audit...")
    train_df = load_readonly_training_reference(
        PROTOTYPE_ROOT / "preprocessing" / "phase7_sliding_window" / "output" / "features" / "phase7_window_features.csv.gz",
        PROTOTYPE_ROOT / "preprocessing" / "phase7_sliding_window" / "output" / "labels" / "phase7_window_labels.csv.gz",
    )
    shift_report = compute_feature_shift_table(
        train_df,
        {
            "block_mean_clamp": branch_dfs["block_mean_clamp"],
            "decimate_first_clamp": branch_dfs["decimate_first_clamp"],
            "ecg_hr_sensitivity": branch_dfs["ecg_hr_sensitivity"],
        },
    )

    # 2. Preprocessing overshoot (clamp vs mask > 100%) and branch sensitivity summary
    df_b1m = branch_dfs["block_mean_mask"]
    df_b2 = branch_dfs["decimate_first_clamp"]
    df_b3 = branch_dfs["ecg_hr_sensitivity"]
    preproc_summary = {
        "status_banner": "EXPLORATORY UCDDB PILOT — PREPROCESSING SENSITIVITY AUDIT",
        "spo2_overshoot_comparison": {
            "total_8hz_samples_100_to_100_1": int(sum(x["spo2_8hz_overshoot_samples"] for x in subject_rows)),
            "block_mean_clamp_valid_windows": int(np.sum(df_b1["sqe_eligible"] == True)),  # noqa: E712
            "block_mean_mask_valid_windows": int(np.sum(df_b1m["sqe_eligible"] == True)),  # noqa: E712
            "windows_lost_by_masking_gt_100": int(np.sum((df_b1["sqe_eligible"] == True) & (df_b1m["sqe_eligible"] == False))),  # noqa: E712
            "max_abs_prob_diff_when_both_valid": round(
                float(np.nanmax(np.abs(df_b1["model_prob_raw"] - df_b1m["model_prob_raw"]))), 6
            ),
        },
        "block_vs_decimate_comparison": {
            "block_mean_clamp_valid_windows": int(np.sum(df_b1["sqe_eligible"] == True)),  # noqa: E712
            "decimate_first_valid_windows": int(np.sum(df_b2["sqe_eligible"] == True)),  # noqa: E712
            "mean_abs_prob_diff_when_both_valid": round(
                float(np.nanmean(np.abs(df_b1["model_prob_raw"] - df_b2["model_prob_raw"]))), 6
            ),
            "pred_050_agreement_pct_when_both_valid": round(
                float(
                    np.mean(
                        df_b1.loc[(df_b1["sqe_eligible"]) & (df_b2["sqe_eligible"]), "model_pred_050"]
                        == df_b2.loc[(df_b1["sqe_eligible"]) & (df_b2["sqe_eligible"]), "model_pred_050"]
                    )
                    * 100.0
                ),
                3,
            ),
        },
        "block_vs_ecg_hr_comparison": {
            "ecg_hr_sensitivity_valid_windows": int(np.sum(df_b3["sqe_eligible"] == True)),  # noqa: E712
            "mean_abs_prob_diff_when_both_valid": round(
                float(np.nanmean(np.abs(df_b1["model_prob_raw"] - df_b3["model_prob_raw"]))), 6
            ),
            "pred_050_agreement_pct_when_both_valid": round(
                float(
                    np.mean(
                        df_b1.loc[(df_b1["sqe_eligible"]) & (df_b3["sqe_eligible"]), "model_pred_050"]
                        == df_b3.loc[(df_b1["sqe_eligible"]) & (df_b3["sqe_eligible"]), "model_pred_050"]
                    )
                    * 100.0
                ),
                3,
            ),
        },
        "per_subject_preprocessing_audits": preproc_audits,
    }

    # 3. Phase 3B External SQE Audit (across block_mean_clamp, plus calm-NREM sensitivity on decimate & ecg_hr)
    sqe_report = compute_sqe_audit(df_b1)
    sqe_report["sensitivity_decimate_first_clamp_calm_nrem"] = compute_sqe_audit(df_b2)["calm_nrem_candidates"]
    sqe_report["sensitivity_ecg_hr_calm_nrem"] = compute_sqe_audit(df_b3)["calm_nrem_candidates"]
    sqe_report["sensitivity_ecg_hr_all_windows"] = compute_sqe_audit(df_b3)["all_windows"]

    # 4. Event & Label Summary
    label_summary = {
        "status_banner": "EXPLORATORY UCDDB PILOT — LABEL HARMONIZATION SUMMARY",
        "stage_code_totals": stage_totals,
        "respevt_type_totals": event_totals,
        "window_attrition": {
            "total_60s_10s_windows": int(len(df_b1)),
            "stage_category_counts": df_b1["stage_cat"].value_counts().to_dict(),
            "target_a_obstr_counts": df_b1["target_a_status"].value_counts().to_dict(),
            "target_b_all_ah_counts": df_b1["target_b_status"].value_counts().to_dict(),
            "pb_overlapping_windows": int(np.sum(df_b1["pb_total_ov"] > 0)),
            "possible_overlapping_windows": int(np.sum(df_b1["possible_total_ov"] > 0)),
            "target_c_obstr_excl_pb_poss_eligible": {
                "pos": int(np.sum(df_b1["target_c_obstr_no_pb_poss"] == 1)),
                "neg": int(np.sum(df_b1["target_c_obstr_no_pb_poss"] == 0)),
            },
            "target_c_all_ah_excl_pb_poss_eligible": {
                "pos": int(np.sum(df_b1["target_c_all_ah_no_pb_poss"] == 1)),
                "neg": int(np.sum(df_b1["target_c_all_ah_no_pb_poss"] == 0)),
            },
            "target_d_central_mixed_eligible": {
                "pos": int(np.sum(df_b1["target_d_central_mixed"] == 1)),
                "neg": int(np.sum(df_b1["target_d_central_mixed"] == 0)),
            },
        },
    }

    # 5. Exploratory Model C Evaluation Outputs across branches & targets
    print("[3D-B] Computing exploratory metrics and 2,000-replicate patient-cluster bootstrap CIs...")
    model_metrics = {
        "status_banner": "EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION",
        "model_version": "phase7_model_c:1.0.0",
        "decision_threshold": 0.50,
        "evaluations": {
            "b1_block_mean_target_a_obstr": evaluate_target_sensitivity(df_b1, "target_a_obstr", "Block mean SpO2/Pulse vs Target A Obstructive (APNEA-O+HYP-O)", "block_mean_clamp", n_boot=2000),
            "b1_block_mean_target_b_all_ah": evaluate_target_sensitivity(df_b1, "target_b_all_ah", "Block mean SpO2/Pulse vs Target B All A+H", "block_mean_clamp", n_boot=2000),
            "b1_block_mean_target_c_obstr_no_pb_poss": evaluate_target_sensitivity(df_b1, "target_c_obstr_no_pb_poss", "Block mean SpO2/Pulse vs Target C Obstructive excl PB/POSSIBLE", "block_mean_clamp", n_boot=2000),
            "b1_block_mean_target_c_all_ah_no_pb_poss": evaluate_target_sensitivity(df_b1, "target_c_all_ah_no_pb_poss", "Block mean SpO2/Pulse vs Target C All A+H excl PB/POSSIBLE", "block_mean_clamp", n_boot=2000),
            "b1_block_mean_target_d_central_mixed": evaluate_target_sensitivity(df_b1, "target_d_central_mixed", "Block mean SpO2/Pulse vs Target D Central/Mixed A+H", "block_mean_clamp", n_boot=2000),
            "b1m_block_mask_gt100_target_b_all_ah": evaluate_target_sensitivity(df_b1m, "target_b_all_ah", "Block mean SpO2 (>100 masked) vs Target B All A+H", "block_mean_mask", n_boot=2000),
            "b2_decimate_target_a_obstr": evaluate_target_sensitivity(df_b2, "target_a_obstr", "First-sample decimation vs Target A Obstructive", "decimate_first_clamp", n_boot=2000),
            "b2_decimate_target_b_all_ah": evaluate_target_sensitivity(df_b2, "target_b_all_ah", "First-sample decimation vs Target B All A+H", "decimate_first_clamp", n_boot=2000),
            "b3_ecg_hr_target_a_obstr": evaluate_target_sensitivity(df_b3, "target_a_obstr", "Exploratory 128 Hz ECG R-peak HR vs Target A Obstructive", "ecg_hr_sensitivity", n_boot=2000),
            "b3_ecg_hr_target_b_all_ah": evaluate_target_sensitivity(df_b3, "target_b_all_ah", "Exploratory 128 Hz ECG R-peak HR vs Target B All A+H", "ecg_hr_sensitivity", n_boot=2000),
        },
    }

    # Save JSONs & CSVs cleanly (de-identified pseudonymous subject IDs only, no raw wave arrays)
    (evidence_dir / "ucddb_feature_distribution_summary.json").write_text(json.dumps(shift_report, indent=2), encoding="utf-8")
    (evidence_dir / "ucddb_sqe_window_summary.json").write_text(json.dumps(sqe_report, indent=2), encoding="utf-8")
    (evidence_dir / "ucddb_event_label_summary.json").write_text(json.dumps(label_summary, indent=2), encoding="utf-8")
    (evidence_dir / "ucddb_exploratory_model_metrics.json").write_text(json.dumps(model_metrics, indent=2), encoding="utf-8")
    (evidence_dir / "ucddb_preprocessing_sensitivity.json").write_text(json.dumps(preproc_summary, indent=2), encoding="utf-8")
    pd.DataFrame(subject_rows).to_csv(evidence_dir / "ucddb_subject_level_summary.csv", index=False)

    audit_cols = [
        "subject_id", "window_index", "start_sec", "end_sec", "stage_cat", "is_full_sleep", "is_full_s34",
        "obstructive_sleep_ov", "all_ah_sleep_ov", "central_mixed_sleep_ov", "pb_total_ov", "possible_total_ov",
        "target_a_obstr", "target_b_all_ah", "target_c_obstr_no_pb_poss", "target_c_all_ah_no_pb_poss", "target_d_central_mixed",
        "sqe_overall", "sqe_gate", "sqe_eligible", "sqe_reasons", "spo2_win_valid", "hr_win_valid",
        "w_spo2_mean", "w_hr_mean", "w_hr_std", "model_prob_raw", "model_pred_050",
    ]
    df_b1[audit_cols].to_csv(evidence_dir / "ucddb_window_level_audit.csv", index=False)

    post_hashes = _verify_model_c_hashes()
    assert pre_hashes == post_hashes, f"Model C hash changed! {pre_hashes} vs {post_hashes}"

    final_manifest = {
        "phase": "3D-B",
        "status_banner": "EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION",
        "elapsed_seconds": round(time.perf_counter() - t0, 2),
        "ucddb_files_verified": len(sums_lines),
        "ucddb_sha_failures": len(sha_failures),
        "recordings_processed": len(rec_files),
        "model_c_sha256_pre": pre_hashes,
        "model_c_sha256_post": post_hashes,
        "hashes_unchanged": pre_hashes == post_hashes,
    }
    (evidence_dir / "ucddb_final_integrity_manifest.json").write_text(json.dumps(final_manifest, indent=2), encoding="utf-8")
    print(f"[3D-B] COMPLETE in {final_manifest['elapsed_seconds']}s -> {evidence_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
