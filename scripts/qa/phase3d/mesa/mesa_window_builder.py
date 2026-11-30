"""
60s / 10s causal sliding window builder and 7-branch target matrix generator for MESA Sleep.

Reuses shared continuous interval merging and Formulation C `FULL_SLEEP` + `>= 10.0s` / `0.0s`
threshold rules from `ucddb_window_builder.py` to prevent label-semantics drift across cohorts.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional

from scripts.qa.phase3d.ucddb_window_builder import (
    _assign_binary_formulation_c,
    _merged_sleep_event_overlap,
    _sleep_partition_duration,
)

from .mesa_label_harmonizer import (
    ALL_AH_TAGS,
    ARTIFACT_OR_PB_TAGS,
    CENTRAL_MIXED_TAGS,
    OBSTR_NO_UNSURE_TAGS,
    PRIMARY_3PCT_TAGS,
    PRIMARY_4PCT_TAGS,
    PRIMARY_OBSTR_TAGS,
    TAG_PB,
    TAG_SPO2_ARTIFACT,
    harmonize_mesa_events,
)
from .mesa_xml_parser import MesaXmlAnnotation


@dataclass
class MesaWindowLabelRecord:
    window_index: int
    start_sec: int
    end_sec: int
    stage_cat: str
    is_full_sleep: bool
    is_full_s34: bool
    # Overlap durations (seconds)
    primary_obstr_sleep_ov: float
    obstr_no_unsure_sleep_ov: float
    all_ah_sleep_ov: float
    central_mixed_sleep_ov: float
    primary_3pct_sleep_ov: float
    primary_4pct_sleep_ov: float
    pb_total_ov: float
    spo2_artifact_total_ov: float
    event_tags_all: str
    # 7 Pre-registered Target Branches
    target_primary_obstr: Optional[int]
    target_primary_status: str
    target_all_ah: Optional[int]
    target_all_ah_status: str
    target_no_unsure_sensitivity: Optional[int]
    target_hypopnea_3pct: Optional[int]
    target_hypopnea_4pct: Optional[int]
    target_central_mixed: Optional[int]
    target_exclude_pb_artifact: Optional[int]


def build_mesa_windows(
    xml_ann: MesaXmlAnnotation,
    total_edf_seconds: int,
    window_sec: int = 60,
    stride_sec: int = 10,
) -> List[MesaWindowLabelRecord]:
    """
    Generates all 60s/10s windows for a MESA recording cleanly across `[0, total_edf_seconds)`.
    """
    harm = harmonize_mesa_events(xml_ann)
    events = harm.resp_events
    stages = xml_ann.stages
    records: List[MesaWindowLabelRecord] = []

    w_idx = 0
    for start in range(0, total_edf_seconds - window_sec + 1, stride_sec):
        end = start + window_sec
        part = _sleep_partition_duration(float(start), float(end), stages)
        is_full_sleep = bool(part["is_full_sleep"])
        is_full_s34 = bool(part["is_full_s34"])

        _, obstr_ov, tags_p = _merged_sleep_event_overlap(float(start), float(end), events, PRIMARY_OBSTR_TAGS, stages)
        _, no_un_ov, _ = _merged_sleep_event_overlap(float(start), float(end), events, OBSTR_NO_UNSURE_TAGS, stages)
        _, all_ah_ov, tags_a = _merged_sleep_event_overlap(float(start), float(end), events, ALL_AH_TAGS, stages)
        _, cm_ov, _ = _merged_sleep_event_overlap(float(start), float(end), events, CENTRAL_MIXED_TAGS, stages)
        _, ov_3pct, _ = _merged_sleep_event_overlap(float(start), float(end), events, PRIMARY_3PCT_TAGS, stages)
        _, ov_4pct, _ = _merged_sleep_event_overlap(float(start), float(end), events, PRIMARY_4PCT_TAGS, stages)
        pb_tot, _, tags_pb = _merged_sleep_event_overlap(float(start), float(end), events, {TAG_PB}, stages)
        art_tot, _, tags_art = _merged_sleep_event_overlap(float(start), float(end), events, {TAG_SPO2_ARTIFACT}, stages)

        t_prim, st_prim = _assign_binary_formulation_c(is_full_sleep, obstr_ov)
        t_all, st_all = _assign_binary_formulation_c(is_full_sleep, all_ah_ov)
        t_noun, _ = _assign_binary_formulation_c(is_full_sleep, no_un_ov)
        t_3pct, _ = _assign_binary_formulation_c(is_full_sleep, ov_3pct)
        t_4pct, _ = _assign_binary_formulation_c(is_full_sleep, ov_4pct)
        t_cm, _ = _assign_binary_formulation_c(is_full_sleep, cm_ov)

        t_no_pb_art: Optional[int] = t_prim if (pb_tot <= 1e-6 and art_tot <= 1e-6) else None
        all_tags = sorted(set(tags_p + tags_a + tags_pb + tags_art))

        records.append(
            MesaWindowLabelRecord(
                window_index=w_idx,
                start_sec=start,
                end_sec=end,
                stage_cat=str(part["stage_cat"]),
                is_full_sleep=is_full_sleep,
                is_full_s34=is_full_s34,
                primary_obstr_sleep_ov=obstr_ov,
                obstr_no_unsure_sleep_ov=no_un_ov,
                all_ah_sleep_ov=all_ah_ov,
                central_mixed_sleep_ov=cm_ov,
                primary_3pct_sleep_ov=ov_3pct,
                primary_4pct_sleep_ov=ov_4pct,
                pb_total_ov=pb_tot,
                spo2_artifact_total_ov=art_tot,
                event_tags_all=";".join(all_tags),
                target_primary_obstr=t_prim,
                target_primary_status=st_prim,
                target_all_ah=t_all,
                target_all_ah_status=st_all,
                target_no_unsure_sensitivity=t_noun,
                target_hypopnea_3pct=t_3pct,
                target_hypopnea_4pct=t_4pct,
                target_central_mixed=t_cm,
                target_exclude_pb_artifact=t_no_pb_art,
            )
        )
        w_idx += 1

    return records
