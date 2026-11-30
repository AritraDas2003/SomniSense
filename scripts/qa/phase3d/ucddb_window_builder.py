"""
Builds 60s/10s causal sliding windows and Formulation C target & sensitivity labels for UCDDB.
Reproduces exact interval-merging and continuous sleep/wake partitioning from Phase 7 `label_pipeline.py`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from .ucddb_annotation_parser import (
    ALL_AH_TYPES,
    CENTRAL_MIXED_AH_TYPES,
    OBSTRUCTIVE_AH_TYPES,
    RespEvent,
    SleepEpoch,
)


def merge_intervals(intervals: List[Tuple[float, float]]) -> List[Tuple[float, float]]:
    if not intervals:
        return []
    ivs = sorted(intervals, key=lambda x: x[0])
    merged = [ivs[0]]
    for s, e in ivs[1:]:
        ps, pe = merged[-1]
        if s <= pe:
            merged[-1] = (ps, max(pe, e))
        else:
            merged.append((s, e))
    return merged


def _sleep_partition_duration(
    w_start: float,
    w_end: float,
    epochs: List[SleepEpoch],
) -> Dict[str, Any]:
    w_dur = w_end - w_start
    w_sleep = 0.0
    w_wake = 0.0
    w_unknown = 0.0
    w_s34 = 0.0
    cov = 0.0
    for ep in epochs:
        if ep.start_sec >= w_end:
            break
        if ep.end_sec <= w_start:
            continue
        s0 = max(w_start, ep.start_sec)
        s1 = min(w_end, ep.end_sec)
        if s1 > s0:
            d = s1 - s0
            cov += d
            if ep.category == "SLEEP":
                w_sleep += d
                if ep.is_nrem_s34:
                    w_s34 += d
            elif ep.category == "WAKE":
                w_wake += d
            else:
                w_unknown += d
    if cov < w_dur - 1e-6:
        w_unknown += w_dur - cov

    is_full_sleep = abs(w_sleep - w_dur) < 1e-4
    is_wake_only = abs(w_wake - w_dur) < 1e-4
    is_mixed = w_sleep > 1e-4 and w_wake > 1e-4 and w_unknown < 1e-4
    if is_full_sleep:
        cat = "FULL_SLEEP"
    elif is_wake_only:
        cat = "WAKE_ONLY"
    elif is_mixed:
        cat = "MIXED_SLEEP_WAKE"
    else:
        cat = "UNKNOWN_OR_PARTIAL"
    return {
        "sleep_sec": round(w_sleep, 6),
        "wake_sec": round(w_wake, 6),
        "unknown_sec": round(w_unknown, 6),
        "s34_sec": round(w_s34, 6),
        "is_full_sleep": is_full_sleep,
        "is_full_s34": abs(w_s34 - w_dur) < 1e-4,
        "stage_cat": cat,
    }


def _merged_sleep_event_overlap(
    w_start: float,
    w_end: float,
    events: List[RespEvent],
    allowed_types: set[str],
    epochs: List[SleepEpoch],
) -> Tuple[float, float, List[str]]:
    ivs: List[Tuple[float, float]] = []
    types_hit: List[str] = []
    for ev in events:
        if ev.raw_type not in allowed_types:
            continue
        if ev.start_sec >= w_end:
            break
        if ev.end_sec <= w_start:
            continue
        s0 = max(w_start, ev.start_sec)
        s1 = min(w_end, ev.end_sec)
        if s1 > s0:
            ivs.append((s0, s1))
            if ev.raw_type not in types_hit:
                types_hit.append(ev.raw_type)

    union_ivs = merge_intervals(ivs)
    total_ov = sum(e - s for s, e in union_ivs)
    sleep_ov = 0.0
    for s, e in union_ivs:
        for ep in epochs:
            if ep.start_sec >= e:
                break
            if ep.end_sec <= s:
                continue
            j0 = max(s, ep.start_sec)
            j1 = min(e, ep.end_sec)
            if j1 > j0 and ep.category == "SLEEP":
                sleep_ov += j1 - j0
    return round(total_ov, 6), round(sleep_ov, 6), types_hit


def _assign_binary_formulation_c(is_full_sleep: bool, sleep_ov: float) -> Tuple[Optional[int], str]:
    if not is_full_sleep:
        return None, "EXCLUDED"
    if sleep_ov >= 10.0 - 1e-9:
        return 1, "ELIGIBLE_POS"
    if sleep_ov <= 1e-6:
        return 0, "ELIGIBLE_NEG"
    return None, "AMBIGUOUS"


@dataclass
class WindowLabelRecord:
    window_index: int
    start_sec: int
    end_sec: int
    stage_cat: str
    is_full_sleep: bool
    is_full_s34: bool
    # Raw overlaps
    obstructive_sleep_ov: float
    all_ah_sleep_ov: float
    central_mixed_sleep_ov: float
    pb_total_ov: float
    possible_total_ov: float
    event_types_all: str
    # Target branches
    target_a_obstr: Optional[int]
    target_a_status: str
    target_b_all_ah: Optional[int]
    target_b_status: str
    target_c_obstr_no_pb_poss: Optional[int]
    target_c_all_ah_no_pb_poss: Optional[int]
    target_d_central_mixed: Optional[int]
    target_d_status: str


def build_ucddb_window_labels(
    total_seconds: int,
    epochs: List[SleepEpoch],
    events: List[RespEvent],
    window_duration: int = 60,
    stride: int = 10,
) -> List[WindowLabelRecord]:
    """Generates complete [t, t+60) windows with 10s stride and all Phase 3D-B sensitivity targets."""
    if total_seconds < window_duration:
        return []

    records: List[WindowLabelRecord] = []
    n_win = (total_seconds - window_duration) // stride + 1
    for k in range(n_win):
        w_start = k * stride
        w_end = w_start + window_duration
        sp = _sleep_partition_duration(float(w_start), float(w_end), epochs)

        _, obstr_sl, obstr_types = _merged_sleep_event_overlap(
            float(w_start), float(w_end), events, OBSTRUCTIVE_AH_TYPES, epochs
        )
        _, all_ah_sl, all_ah_types = _merged_sleep_event_overlap(
            float(w_start), float(w_end), events, ALL_AH_TYPES, epochs
        )
        _, cm_sl, _ = _merged_sleep_event_overlap(
            float(w_start), float(w_end), events, CENTRAL_MIXED_AH_TYPES, epochs
        )
        pb_tot, _, _ = _merged_sleep_event_overlap(float(w_start), float(w_end), events, {"PB"}, epochs)
        poss_tot, _, _ = _merged_sleep_event_overlap(float(w_start), float(w_end), events, {"POSSIBLE"}, epochs)

        has_pb_or_poss = (pb_tot > 1e-6) or (poss_tot > 1e-6)

        y_a, st_a = _assign_binary_formulation_c(sp["is_full_sleep"], obstr_sl)
        # Note: if window has central/mixed overlap > 0 alongside 0 obstructive overlap, do NOT count it as clean obstructive negative in Target A!
        if y_a == 0 and cm_sl > 1e-6:
            y_a = None
            st_a = "EXCLUDED_CENTRAL_MIXED_CONTAM"

        y_b, st_b = _assign_binary_formulation_c(sp["is_full_sleep"], all_ah_sl)
        y_d, st_d = _assign_binary_formulation_c(sp["is_full_sleep"], cm_sl)
        if y_d == 0 and obstr_sl > 1e-6:
            y_d = None
            st_d = "EXCLUDED_OBSTR_CONTAM"

        # Target C excludes PB EVENT & POSSIBLE overlaps (> 0s) from eligible targets
        y_c_obstr = None if (y_a is None or has_pb_or_poss) else y_a
        y_c_all = None if (y_b is None or has_pb_or_poss) else y_b
        # Also quarantine PB/POSSIBLE from clean negative class in Targets A & B so PB isn't labeled normal!
        if y_a == 0 and has_pb_or_poss:
            y_a = None
            st_a = "EXCLUDED_PB_OR_POSSIBLE"
        if y_b == 0 and has_pb_or_poss:
            y_b = None
            st_b = "EXCLUDED_PB_OR_POSSIBLE"

        records.append(
            WindowLabelRecord(
                window_index=k,
                start_sec=w_start,
                end_sec=w_end,
                stage_cat=sp["stage_cat"],
                is_full_sleep=sp["is_full_sleep"],
                is_full_s34=sp["is_full_s34"],
                obstructive_sleep_ov=obstr_sl,
                all_ah_sleep_ov=all_ah_sl,
                central_mixed_sleep_ov=cm_sl,
                pb_total_ov=pb_tot,
                possible_total_ov=poss_tot,
                event_types_all=";".join(sorted(set(all_ah_types) | ({"PB"} if pb_tot > 0 else set()) | ({"POSSIBLE"} if poss_tot > 0 else set()))),
                target_a_obstr=y_a,
                target_a_status=st_a,
                target_b_all_ah=y_b,
                target_b_status=st_b,
                target_c_obstr_no_pb_poss=y_c_obstr,
                target_c_all_ah_no_pb_poss=y_c_all,
                target_d_central_mixed=y_d,
                target_d_status=st_d,
            )
        )
    return records
