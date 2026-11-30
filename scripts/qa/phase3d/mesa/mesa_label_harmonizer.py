"""
MESA Sleep Label Harmonization & Formulation C Sensitivity Engine.

Maps MESA respiratory annotations into continuous `[start_sec, end_sec)` causal window labels
while handling MESA-specific conventions:
1. Primary `Hypopnea` (30%-50% flow reduction) + `Unsure` (>50% flow reduction) combined.
2. Hypopnea criteria disaggregation (`>= 3%` desaturation vs `>= 4%` desaturation vs all scored
   hypopneas/unsure when `SpO2 desaturation` companion events or `<Desaturation>` metadata exist).
3. All-A+H sensitivity (`Obstructive apnea` + `Central apnea` + `Mixed apnea` + `Hypopnea` + `Unsure`).
4. Central/Mixed isolation, Ambiguous `(0, 10s)` boundary tracking, and Periodic Breathing / SpO2 artifact exclusions.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

from scripts.qa.phase3d.ucddb_annotation_parser import RespEvent

from .mesa_xml_parser import (
    CAT_CENTRAL_APNEA,
    CAT_HYPOPNEA_30_50,
    CAT_HYPOPNEA_GT50_UNSURE,
    CAT_MIXED_APNEA,
    CAT_OBSTRUCTIVE_APNEA,
    CAT_PERIODIC_BREATHING,
    CAT_SPO2_ARTIFACT,
    CAT_SPO2_DESATURATION,
    MesaScoredEvent,
    MesaXmlAnnotation,
)

# Canonical raw_type tags passed to shared `_merged_sleep_event_overlap`
TAG_OBSTR_APNEA = "MESA_OBSTR_APNEA"
TAG_CENTRAL_APNEA = "MESA_CENTRAL_APNEA"
TAG_MIXED_APNEA = "MESA_MIXED_APNEA"
TAG_HYPOP_30_50 = "MESA_HYPOPNEA_30_50"
TAG_HYPOP_UNSURE_GT50 = "MESA_HYPOPNEA_UNSURE_GT50"
TAG_HYPOP_ANY_3PCT = "MESA_HYPOP_3PCT_LINKED"
TAG_HYPOP_ANY_4PCT = "MESA_HYPOP_4PCT_LINKED"
TAG_PB = "MESA_PERIODIC_BREATHING"
TAG_SPO2_ARTIFACT = "MESA_SPO2_ARTIFACT"

PRIMARY_OBSTR_TAGS = {TAG_OBSTR_APNEA, TAG_HYPOP_30_50, TAG_HYPOP_UNSURE_GT50}
OBSTR_NO_UNSURE_TAGS = {TAG_OBSTR_APNEA, TAG_HYPOP_30_50}
ALL_AH_TAGS = {
    TAG_OBSTR_APNEA,
    TAG_CENTRAL_APNEA,
    TAG_MIXED_APNEA,
    TAG_HYPOP_30_50,
    TAG_HYPOP_UNSURE_GT50,
}
CENTRAL_MIXED_TAGS = {TAG_CENTRAL_APNEA, TAG_MIXED_APNEA}
PRIMARY_3PCT_TAGS = {TAG_OBSTR_APNEA, TAG_HYPOP_ANY_3PCT}
PRIMARY_4PCT_TAGS = {TAG_OBSTR_APNEA, TAG_HYPOP_ANY_4PCT}
ARTIFACT_OR_PB_TAGS = {TAG_PB, TAG_SPO2_ARTIFACT}


@dataclass(frozen=True)
class MesaHarmonizedSummary:
    resp_events: List[RespEvent]
    counts: Dict[str, int]
    has_explicit_desaturation_links: bool


def _linked_desaturation_pct(
    hyp_ev: MesaScoredEvent,
    desat_events: List[MesaScoredEvent],
    lead_lag_slack_sec: float = 10.0,
) -> Optional[float]:
    """Determines linked SpO2 desaturation drop (%) from metadata or overlapping `SpO2 desaturation`."""
    if hyp_ev.desaturation_pct is not None:
        return hyp_ev.desaturation_pct
    best_pct: Optional[float] = None
    h0 = hyp_ev.start_sec
    h1 = hyp_ev.end_sec + lead_lag_slack_sec
    for de in desat_events:
        if de.start_sec > h1:
            break
        if de.end_sec < h0:
            continue
        # Overlapping desaturation event found
        pct = de.desaturation_pct if de.desaturation_pct is not None else 3.0
        if best_pct is None or pct > best_pct:
            best_pct = pct
    return best_pct


def harmonize_mesa_events(xml_ann: MesaXmlAnnotation) -> MesaHarmonizedSummary:
    """
    Converts raw MESA XML events into harmonized `RespEvent` intervals sorted by start time,
    emitting explicit tags so all 7 confirmatory + sensitivity branches use identical union logic.
    """
    desat_events = sorted(
        [ev for ev in xml_ann.events if ev.category == CAT_SPO2_DESATURATION],
        key=lambda e: e.start_sec,
    )
    has_links = bool(desat_events) or any(ev.desaturation_pct is not None for ev in xml_ann.events)

    out: List[RespEvent] = []
    counts: Dict[str, int] = {}

    def _emit(tag: str, ev: MesaScoredEvent, possible_flag: bool = False) -> None:
        out.append(
            RespEvent(
                event_index=len(out),
                clock_str=f"{ev.start_sec:.2f}s",
                raw_type=tag,
                start_sec=ev.start_sec,
                end_sec=ev.end_sec,
                duration_sec=ev.duration_sec,
                desat_low=ev.lowest_spo2,
                desat_drop_pct=ev.desaturation_pct,
                pb_cs_flag="PB" if possible_flag else "",
            )
        )
        counts[tag] = counts.get(tag, 0) + 1

    for ev in xml_ann.events:
        if ev.category == CAT_OBSTRUCTIVE_APNEA:
            _emit(TAG_OBSTR_APNEA, ev)
        elif ev.category == CAT_CENTRAL_APNEA:
            _emit(TAG_CENTRAL_APNEA, ev)
        elif ev.category == CAT_MIXED_APNEA:
            _emit(TAG_MIXED_APNEA, ev)
        elif ev.category == CAT_HYPOPNEA_30_50:
            _emit(TAG_HYPOP_30_50, ev)
            pct = _linked_desaturation_pct(ev, desat_events)
            if pct is None or pct >= 3.0 - 1e-9:
                _emit(TAG_HYPOP_ANY_3PCT, ev)
            if pct is not None and pct >= 4.0 - 1e-9:
                _emit(TAG_HYPOP_ANY_4PCT, ev)
        elif ev.category == CAT_HYPOPNEA_GT50_UNSURE:
            _emit(TAG_HYPOP_UNSURE_GT50, ev)
            pct = _linked_desaturation_pct(ev, desat_events)
            if pct is None or pct >= 3.0 - 1e-9:
                _emit(TAG_HYPOP_ANY_3PCT, ev)
            if pct is not None and pct >= 4.0 - 1e-9:
                _emit(TAG_HYPOP_ANY_4PCT, ev)
        elif ev.category == CAT_PERIODIC_BREATHING:
            _emit(TAG_PB, ev, possible_flag=True)
        elif ev.category == CAT_SPO2_ARTIFACT:
            _emit(TAG_SPO2_ARTIFACT, ev)

    out.sort(key=lambda r: (r.start_sec, r.end_sec, r.raw_type))
    return MesaHarmonizedSummary(
        resp_events=out,
        counts=counts,
        has_explicit_desaturation_links=has_links,
    )
