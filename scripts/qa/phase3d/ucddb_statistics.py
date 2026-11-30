"""
Statistical validation, feature distribution shift (PSI / KS vs read-only Phase 7 training cohort),
Phase 3B false-rejection / event-window audits, calibration metrics, and patient-cluster bootstrap.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)

from app.signal_processing import APPROVED_16_PREDICTORS


def load_readonly_training_reference(
    features_path: Path,
    labels_path: Path,
) -> pd.DataFrame:
    """Reads original read-only Gate 4 training benchmark features (N=96,659 across 50 patients)."""
    cols_f = ["patient_id", "window_index"] + APPROVED_16_PREDICTORS
    cols_l = ["patient_id", "window_index", "is_full_sleep_window", "combined_eligible_primary", "binary_label_primary_C"]
    df_f = pd.read_csv(features_path, usecols=cols_f)
    df_l = pd.read_csv(labels_path, usecols=cols_l)
    merged = df_f.merge(df_l, on=["patient_id", "window_index"], how="inner")
    mask = (
        (merged["is_full_sleep_window"] == True)  # noqa: E712
        & (merged["combined_eligible_primary"] == True)  # noqa: E712
        & (merged["binary_label_primary_C"].isin([0, 1]))
    )
    out = merged.loc[mask].reset_index(drop=True)
    assert len(out) == 96659, f"Expected 96,659 training benchmark rows, got {len(out)}"
    return out


def compute_psi(expected: np.ndarray, actual: np.ndarray, bins: int = 10) -> float:
    exp = expected[~np.isnan(expected)]
    act = actual[~np.isnan(actual)]
    if len(exp) < 10 or len(act) < 10:
        return float("nan")
    quantiles = np.linspace(0.0, 1.0, bins + 1)
    edges = np.unique(np.quantile(exp, quantiles))
    if len(edges) < 3:
        # Degenerate discrete feature like spo2_time_below_90 -> fixed histogram fallback
        lo = min(float(np.min(exp)), float(np.min(act)))
        hi = max(float(np.max(exp)), float(np.max(act)))
        if hi <= lo:
            return 0.0
        edges = np.linspace(lo, hi, bins + 1)
    edges[0] = -np.inf
    edges[-1] = np.inf
    exp_cnt, _ = np.histogram(exp, bins=edges)
    act_cnt, _ = np.histogram(act, bins=edges)
    eps = 1e-6
    exp_pct = np.clip(exp_cnt / max(1, len(exp)), eps, None)
    act_pct = np.clip(act_cnt / max(1, len(act)), eps, None)
    return float(np.sum((act_pct - exp_pct) * np.log(act_pct / exp_pct)))


def summarize_array(arr: np.ndarray) -> Dict[str, Any]:
    v = arr[~np.isnan(arr)]
    if len(v) == 0:
        return {"n": 0, "null_count": int(len(arr)), "mean": None}
    q05, q25, q50, q75, q95 = np.percentile(v, [5, 25, 50, 75, 95])
    return {
        "n": int(len(v)),
        "null_count": int(np.sum(np.isnan(arr))),
        "mean": round(float(np.mean(v)), 6),
        "std": round(float(np.std(v, ddof=1)), 6) if len(v) >= 2 else 0.0,
        "median": round(float(q50), 6),
        "q25": round(float(q25), 6),
        "q75": round(float(q75), 6),
        "iqr": round(float(q75 - q25), 6),
        "p05": round(float(q05), 6),
        "p95": round(float(q95), 6),
    }


def compute_feature_shift_table(
    train_df: pd.DataFrame,
    ucddb_branches: Dict[str, pd.DataFrame],
) -> Dict[str, Any]:
    """
    Compares 16 Model C features against N=96,659 training cohort (50 subjects) across each
    valid UCDDB branch, computing BOTH window-level and subject-mean-level comparisons.
    """
    report: Dict[str, Any] = {
        "reference_training_windows": int(len(train_df)),
        "reference_training_subjects": int(train_df["patient_id"].nunique()),
        "features": {},
    }
    train_subj_means = train_df.groupby("patient_id")[APPROVED_16_PREDICTORS].mean()

    for feat in APPROVED_16_PREDICTORS:
        t_vals = train_df[feat].to_numpy(dtype=np.float64)
        t_subj = train_subj_means[feat].to_numpy(dtype=np.float64)
        feat_entry: Dict[str, Any] = {
            "training_window_summary": summarize_array(t_vals),
            "training_subject_mean_summary": summarize_array(t_subj),
            "branches": {},
        }
        for bname, bdf in ucddb_branches.items():
            valid_bdf = bdf[bdf["sqe_eligible"] == True]  # noqa: E712
            u_vals = valid_bdf[feat].to_numpy(dtype=np.float64)
            u_subj = valid_bdf.groupby("subject_id")[feat].mean().to_numpy(dtype=np.float64)
            psi_win = compute_psi(t_vals, u_vals, bins=10)
            v_t = t_vals[~np.isnan(t_vals)]
            v_u = u_vals[~np.isnan(u_vals)]
            ks_win = stats.ks_2samp(v_t, v_u) if len(v_t) > 0 and len(v_u) > 0 else None
            vt_s = t_subj[~np.isnan(t_subj)]
            vu_s = u_subj[~np.isnan(u_subj)]
            ks_subj = stats.ks_2samp(vt_s, vu_s) if len(vt_s) > 0 and len(vu_s) > 0 else None
            feat_entry["branches"][bname] = {
                "ucddb_window_summary": summarize_array(u_vals),
                "ucddb_subject_mean_summary": summarize_array(u_subj),
                "psi_window": None if math.isnan(psi_win) else round(psi_win, 4),
                "ks_window_stat": round(float(ks_win.statistic), 4) if ks_win else None,
                "ks_window_p_unclustered_caveat": float(ks_win.pvalue) if ks_win else None,
                "ks_subject_mean_stat": round(float(ks_subj.statistic), 4) if ks_subj else None,
                "ks_subject_mean_p": round(float(ks_subj.pvalue), 6) if ks_subj else None,
            }
        report["features"][feat] = feat_entry
    return report


def compute_ece_uniform(y_true: np.ndarray, y_prob: np.ndarray, n_bins: int = 10) -> Tuple[float, List[Dict[str, Any]]]:
    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bins_out: List[Dict[str, Any]] = []
    n = len(y_true)
    for b in range(n_bins):
        lo, hi = edges[b], edges[b + 1]
        if b == n_bins - 1:
            m = (y_prob >= lo) & (y_prob <= hi)
        else:
            m = (y_prob >= lo) & (y_prob < hi)
        cnt = int(np.sum(m))
        if cnt > 0:
            acc = float(np.mean(y_true[m]))
            conf = float(np.mean(y_prob[m]))
            ece += (cnt / n) * abs(acc - conf)
            bins_out.append({"bin": f"[{lo:.1f},{hi:.1f}]", "count": cnt, "obs_pos_rate": round(acc, 4), "mean_score": round(conf, 4)})
        else:
            bins_out.append({"bin": f"[{lo:.1f},{hi:.1f}]", "count": 0, "obs_pos_rate": None, "mean_score": None})
    return float(ece), bins_out


def compute_calibration_slope_intercept(y_true: np.ndarray, y_prob: np.ndarray) -> Tuple[Optional[float], Optional[float]]:
    if len(np.unique(y_true)) < 2:
        return None, None
    p_clip = np.clip(y_prob, 1e-7, 1.0 - 1e-7)
    logit_p = np.log(p_clip / (1.0 - p_clip)).reshape(-1, 1)
    lr = LogisticRegression(C=1e6, solver="lbfgs", max_iter=500)
    lr.fit(logit_p, y_true)
    return float(lr.coef_[0, 0]), float(lr.intercept_[0])


def compute_point_metrics(y_true: np.ndarray, y_prob: np.ndarray, threshold: float = 0.50) -> Dict[str, Any]:
    n = int(len(y_true))
    n_pos = int(np.sum(y_true == 1))
    n_neg = int(np.sum(y_true == 0))
    if n == 0 or n_pos == 0 or n_neg == 0:
        return {"n": n, "pos": n_pos, "neg": n_neg, "estimable": False}

    y_pred = (y_prob >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    auroc = float(roc_auc_score(y_true, y_prob))
    auprc = float(average_precision_score(y_true, y_prob))
    sens = float(recall_score(y_true, y_pred, zero_division=0))
    spec = float(tn / (tn + fp)) if (tn + fp) > 0 else 0.0
    ppv = float(precision_score(y_true, y_pred, zero_division=0))
    npv = float(tn / (tn + fn)) if (tn + fn) > 0 else 0.0
    f1 = float(f1_score(y_true, y_pred, zero_division=0))
    bal_acc = float(balanced_accuracy_score(y_true, y_pred))
    acc = float(accuracy_score(y_true, y_pred))
    brier = float(brier_score_loss(y_true, y_prob))
    ll = float(log_loss(y_true, np.clip(y_prob, 1e-12, 1.0 - 1e-12), labels=[0, 1]))
    ece, ece_bins = compute_ece_uniform(y_true, y_prob, n_bins=10)
    cal_slope, cal_intercept = compute_calibration_slope_intercept(y_true, y_prob)

    return {
        "n": n,
        "pos": n_pos,
        "neg": n_neg,
        "prevalence": round(n_pos / n, 4),
        "estimable": True,
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "auroc": round(auroc, 4),
        "auprc": round(auprc, 4),
        "sensitivity": round(sens, 4),
        "specificity": round(spec, 4),
        "precision": round(ppv, 4),
        "npv": round(npv, 4),
        "f1": round(f1, 4),
        "balanced_accuracy": round(bal_acc, 4),
        "accuracy": round(acc, 4),
        "brier_score": round(brier, 4),
        "log_loss": round(ll, 4),
        "ece_10bin": round(ece, 4),
        "calibration_slope": None if cal_slope is None else round(cal_slope, 4),
        "calibration_intercept": None if cal_intercept is None else round(cal_intercept, 4),
        "ece_bins": ece_bins,
    }


def patient_cluster_bootstrap(
    df_eval: pd.DataFrame,
    target_col: str,
    n_boot: int = 2000,
    seed: int = 42,
) -> Dict[str, Any]:
    """
    Nonparametric patient-cluster bootstrap resampling subjects with replacement.
    Marks any replicate lacking both classes as invalid rather than forcing undefined metrics.
    """
    rng = np.random.default_rng(seed)
    subjs = sorted(df_eval["subject_id"].unique().tolist())
    n_subj = len(subjs)
    if n_subj < 2:
        return {"n_subjects": n_subj, "valid_replicates": 0, "ci95": {}}

    clusters = {}
    for s in subjs:
        sub = df_eval[df_eval["subject_id"] == s]
        clusters[s] = (
            sub[target_col].to_numpy(dtype=np.int64),
            sub["model_prob_raw"].to_numpy(dtype=np.float64),
        )

    metric_names = ["auroc", "auprc", "sensitivity", "specificity", "precision", "f1", "balanced_accuracy", "brier_score", "log_loss", "ece_10bin"]
    samples: Dict[str, List[float]] = {m: [] for m in metric_names}
    invalid_single_class = 0

    for _ in range(n_boot):
        chosen = rng.choice(subjs, size=n_subj, replace=True)
        ys = np.concatenate([clusters[c][0] for c in chosen])
        ps = np.concatenate([clusters[c][1] for c in chosen])
        if len(np.unique(ys)) < 2:
            invalid_single_class += 1
            continue
        yp = (ps >= 0.50).astype(int)
        tn, fp, fn, tp = confusion_matrix(ys, yp, labels=[0, 1]).ravel()
        samples["auroc"].append(float(roc_auc_score(ys, ps)))
        samples["auprc"].append(float(average_precision_score(ys, ps)))
        samples["sensitivity"].append(float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0)
        samples["specificity"].append(float(tn / (tn + fp)) if (tn + fp) > 0 else 0.0)
        samples["precision"].append(float(tp / (tp + fp)) if (tp + fp) > 0 else 0.0)
        samples["f1"].append(float(f1_score(ys, yp, zero_division=0)))
        samples["balanced_accuracy"].append(float(balanced_accuracy_score(ys, yp)))
        samples["brier_score"].append(float(brier_score_loss(ys, ps)))
        samples["log_loss"].append(float(log_loss(ys, np.clip(ps, 1e-12, 1.0 - 1e-12), labels=[0, 1])))
        ece_v, _ = compute_ece_uniform(ys, ps, n_bins=10)
        samples["ece_10bin"].append(ece_v)

    valid_reps = n_boot - invalid_single_class
    ci95 = {}
    for m, vals in samples.items():
        if vals:
            lo, hi = np.percentile(vals, [2.5, 97.5])
            ci95[m] = [round(float(lo), 4), round(float(hi), 4)]
        else:
            ci95[m] = None

    return {
        "bootstrap_seed": seed,
        "requested_replicates": n_boot,
        "valid_replicates": int(valid_reps),
        "invalid_single_class_replicates": int(invalid_single_class),
        "ci95": ci95,
    }


def evaluate_target_sensitivity(
    df_branch: pd.DataFrame,
    target_col: str,
    label_desc: str,
    branch_name: str,
    n_boot: int = 2000,
) -> Dict[str, Any]:
    """Computes exploratory metrics strictly for SQE-eligible windows having finite labels in target_col."""
    df_labeled = df_branch[df_branch[target_col].isin([0, 1])].copy()
    df_sqe_ok = df_labeled[df_labeled["sqe_eligible"] == True].copy()  # noqa: E712

    n_subj_labeled = int(df_labeled["subject_id"].nunique())
    n_subj_ok = int(df_sqe_ok["subject_id"].nunique())
    subj_with_pos = int(df_sqe_ok[df_sqe_ok[target_col] == 1]["subject_id"].nunique())
    subj_with_neg = int(df_sqe_ok[df_sqe_ok[target_col] == 0]["subject_id"].nunique())

    ys = df_sqe_ok[target_col].to_numpy(dtype=np.int64)
    ps = df_sqe_ok["model_prob_raw"].to_numpy(dtype=np.float64)
    point = compute_point_metrics(ys, ps, threshold=0.50)
    boot = patient_cluster_bootstrap(df_sqe_ok, target_col=target_col, n_boot=n_boot, seed=42) if point.get("estimable") else None

    # Per-subject metrics summary across subjects having BOTH classes
    subj_aurocs = []
    subj_sens = []
    subj_spec = []
    for _, sdf in df_sqe_ok.groupby("subject_id"):
        sy = sdf[target_col].to_numpy(dtype=np.int64)
        sp = sdf["model_prob_raw"].to_numpy(dtype=np.float64)
        if len(np.unique(sy)) == 2:
            subj_aurocs.append(float(roc_auc_score(sy, sp)))
        yp = (sp >= 0.50).astype(int)
        if np.sum(sy == 1) > 0:
            subj_sens.append(float(recall_score(sy, yp, zero_division=0)))
        if np.sum(sy == 0) > 0:
            subj_spec.append(float(np.mean(yp[sy == 0] == 0)))

    return {
        "status_banner": "EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION",
        "branch": branch_name,
        "target_col": target_col,
        "description": label_desc,
        "subjects_with_labeled_windows": n_subj_labeled,
        "subjects_with_sqe_valid_windows": n_subj_ok,
        "subjects_with_positive_windows": subj_with_pos,
        "subjects_with_negative_windows": subj_with_neg,
        "windows_labeled_before_sqe": int(len(df_labeled)),
        "windows_sqe_rejected_or_degraded": int(len(df_labeled) - len(df_sqe_ok)),
        "windows_evaluated_model_c": int(len(df_sqe_ok)),
        "score_distribution": summarize_array(ps),
        "point_metrics_threshold_050": point,
        "patient_cluster_bootstrap_95ci": boot,
        "per_subject_distribution": {
            "subjects_with_both_classes_for_auroc": int(len(subj_aurocs)),
            "subject_auroc": summarize_array(np.array(subj_aurocs, dtype=np.float64)) if subj_aurocs else None,
            "subject_sensitivity": summarize_array(np.array(subj_sens, dtype=np.float64)) if subj_sens else None,
            "subject_specificity": summarize_array(np.array(subj_spec, dtype=np.float64)) if subj_spec else None,
        },
    }


def compute_sqe_audit(df_primary: pd.DataFrame) -> Dict[str, Any]:
    """Comprehensive Phase 3B external quality-engine audit across sleep, NREM calm, Stage 3-4, and true events."""
    total_w = int(len(df_primary))
    full_sleep = df_primary[df_primary["is_full_sleep"] == True]  # noqa: E712

    def _breakdown(sub: pd.DataFrame) -> Dict[str, Any]:
        n = int(len(sub))
        if n == 0:
            return {"count": 0}
        vc_ov = sub["sqe_overall"].value_counts().to_dict()
        vc_gt = sub["sqe_gate"].value_counts().to_dict()
        reasons: Dict[str, int] = {}
        for rstr in sub["sqe_reasons"]:
            if rstr:
                for tok in str(rstr).split(";"):
                    reasons[tok] = reasons.get(tok, 0) + 1
        return {
            "count": n,
            "trustworthy": int(vc_ov.get("TRUSTWORTHY", 0)),
            "trustworthy_pct": round(vc_ov.get("TRUSTWORTHY", 0) * 100.0 / n, 2),
            "degraded_uncertain": int(vc_ov.get("DEGRADED_UNCERTAIN", 0)),
            "degraded_pct": round(vc_ov.get("DEGRADED_UNCERTAIN", 0) * 100.0 / n, 2),
            "sensor_integrity_failure": int(vc_ov.get("SENSOR_INTEGRITY_FAILURE", 0)),
            "integrity_failure_pct": round(vc_ov.get("SENSOR_INTEGRITY_FAILURE", 0) * 100.0 / n, 2),
            "insufficient_evidence": int(vc_ov.get("INSUFFICIENT_EVIDENCE", 0)),
            "insufficient_pct": round(vc_ov.get("INSUFFICIENT_EVIDENCE", 0) * 100.0 / n, 2),
            "gate_distribution": vc_gt,
            "reason_code_counts": dict(sorted(reasons.items(), key=lambda x: -x[1])),
        }

    # Calm NREM stability candidates: Full sleep, 0 A+H, 0 PB/POSSIBLE, SpO2 mean >= 93%, 60/60 valid coverage
    calm_nrem = full_sleep[
        (full_sleep["all_ah_sleep_ov"] <= 1e-6)
        & (full_sleep["pb_total_ov"] <= 1e-6)
        & (full_sleep["possible_total_ov"] <= 1e-6)
        & (full_sleep["w_spo2_mean"] >= 93.0)
        & (full_sleep["spo2_win_valid"] >= 48)
        & (full_sleep["hr_win_valid"] >= 48)
    ]
    calm_s34 = calm_nrem[calm_nrem["is_full_s34"] == True]  # noqa: E712

    # Separate breakdown for calm NREM windows flagged for non-artifact constancy/flatline vs noise/drift vs OOM
    calm_rejected = calm_nrem[calm_nrem["sqe_eligible"] == False]  # noqa: E712
    calm_const_flags = calm_rejected[calm_rejected["sqe_reasons"].str.contains("FLATLINE|FREEZE", na=False)]

    # True Positive event windows
    ev_all_ah = full_sleep[full_sleep["target_b_all_ah"] == 1]
    ev_obstr = full_sleep[full_sleep["target_a_obstr"] == 1]
    ev_cm = full_sleep[full_sleep["target_d_central_mixed"] == 1]

    by_ev_type = {}
    for etype in ("APNEA-O", "HYP-O", "APNEA-C", "HYP-C", "APNEA-M", "HYP-M"):
        sub_e = ev_all_ah[ev_all_ah["event_types_all"].str.contains(etype, na=False)]
        by_ev_type[etype] = _breakdown(sub_e)

    # Subject-level summary of rejection rates
    subj_rates = []
    for sid, sdf in full_sleep.groupby("subject_id"):
        n_fs = len(sdf)
        subj_rates.append({
            "subject_id": sid,
            "full_sleep_windows": int(n_fs),
            "trustworthy_pct": round(float(np.mean(sdf["sqe_eligible"]) * 100.0), 2),
        })

    return {
        "status_banner": "EXPLORATORY UCDDB PHASE 3B SQE AUDIT — PROVISIONAL THRESHOLDS UNCHANGED",
        "all_windows": _breakdown(df_primary),
        "full_sleep_windows": _breakdown(full_sleep),
        "wake_only_windows": _breakdown(df_primary[df_primary["stage_cat"] == "WAKE_ONLY"]),
        "mixed_sleep_wake_windows": _breakdown(df_primary[df_primary["stage_cat"] == "MIXED_SLEEP_WAKE"]),
        "calm_nrem_candidates": {
            **_breakdown(calm_nrem),
            "flagged_flatline_or_freeze_count": int(len(calm_const_flags)),
            "calm_rejected_hr_std_summary": summarize_array(calm_rejected["w_hr_std"].to_numpy(dtype=np.float64)),
            "calm_accepted_hr_std_summary": summarize_array(
                calm_nrem[calm_nrem["sqe_eligible"] == True]["w_hr_std"].to_numpy(dtype=np.float64)  # noqa: E712
            ),
        },
        "calm_stage34_deep_sleep_subset": _breakdown(calm_s34),
        "positive_event_windows_all_ah": _breakdown(ev_all_ah),
        "positive_event_windows_obstructive": _breakdown(ev_obstr),
        "positive_event_windows_central_mixed": _breakdown(ev_cm),
        "positive_event_windows_by_type": by_ev_type,
        "subject_trustworthy_distribution": subj_rates,
    }
