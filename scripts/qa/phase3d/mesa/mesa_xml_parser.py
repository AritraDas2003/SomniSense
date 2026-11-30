"""
Dual XML annotation parser for MESA Sleep (Compumedics Profusion XML + NSRR Harmonized XML).

Crucial MESA scoring convention handled explicitly:
- `Hypopnea`: 30%-50% airflow reduction
- `Unsure`: >50% airflow reduction (Compumedics Profusion / NSRR export convention --
  NOT scorer uncertainty; excluding `Unsure` silently drops severe hypopneas!).

Both XML formats are parsed deterministically into canonical `SleepEpoch` and `MesaEvent`
records compatible with continuous `[start_sec, end_sec)` window harmonization, and an
equivalence checker verifies cross-format consistency when both XML files are present.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from scripts.qa.phase3d.ucddb_annotation_parser import RespEvent, SleepEpoch

# Canonical event categories
CAT_OBSTRUCTIVE_APNEA = "OBSTRUCTIVE_APNEA"
CAT_CENTRAL_APNEA = "CENTRAL_APNEA"
CAT_MIXED_APNEA = "MIXED_APNEA"
CAT_HYPOPNEA_30_50 = "HYPOPNEA_30_50"
CAT_HYPOPNEA_GT50_UNSURE = "HYPOPNEA_GT50_UNSURE"
CAT_PERIODIC_BREATHING = "PERIODIC_BREATHING"
CAT_SPO2_DESATURATION = "SPO2_DESATURATION"
CAT_SPO2_ARTIFACT = "SPO2_ARTIFACT"
CAT_AROUSAL = "AROUSAL"
CAT_STAGE = "SLEEP_STAGE"
CAT_OTHER = "OTHER"

# Stage code mappings (Compumedics Profusion integer codes and NSRR concept strings)
_STAGE_MAP: Dict[str, Tuple[str, str, bool]] = {
    "0": ("W", "WAKE", False),
    "wake": ("W", "WAKE", False),
    "wake|0": ("W", "WAKE", False),
    "1": ("N1", "SLEEP", False),
    "stage 1 sleep": ("N1", "SLEEP", False),
    "stage 1 sleep|1": ("N1", "SLEEP", False),
    "n1": ("N1", "SLEEP", False),
    "2": ("N2", "SLEEP", False),
    "stage 2 sleep": ("N2", "SLEEP", False),
    "stage 2 sleep|2": ("N2", "SLEEP", False),
    "n2": ("N2", "SLEEP", False),
    "3": ("N3", "SLEEP", True),
    "stage 3 sleep": ("N3", "SLEEP", True),
    "stage 3 sleep|3": ("N3", "SLEEP", True),
    "n3": ("N3", "SLEEP", True),
    "4": ("N4", "SLEEP", True),
    "stage 4 sleep": ("N4", "SLEEP", True),
    "stage 4 sleep|4": ("N4", "SLEEP", True),
    "n4": ("N4", "SLEEP", True),
    "5": ("REM", "SLEEP", False),
    "rem sleep": ("REM", "SLEEP", False),
    "rem sleep|5": ("REM", "SLEEP", False),
    "rem": ("REM", "SLEEP", False),
    "6": ("UNSCORED", "UNKNOWN", False),
    "9": ("UNSCORED", "UNKNOWN", False),
    "-1": ("UNSCORED", "UNKNOWN", False),
    "unscored": ("UNSCORED", "UNKNOWN", False),
    "unscored|9": ("UNSCORED", "UNKNOWN", False),
    "movement": ("UNSCORED", "UNKNOWN", False),
    "movement|6": ("UNSCORED", "UNKNOWN", False),
}


@dataclass(frozen=True)
class MesaScoredEvent:
    category: str
    raw_name: str
    raw_type: str
    start_sec: float
    duration_sec: float
    end_sec: float
    signal_location: str = ""
    lowest_spo2: Optional[float] = None
    desaturation_pct: Optional[float] = None

    def to_resp_event(self, event_index: int = 0) -> RespEvent:
        return RespEvent(
            event_index=event_index,
            clock_str=f"{self.start_sec:.2f}s",
            raw_type=self.category,
            start_sec=self.start_sec,
            end_sec=self.end_sec,
            duration_sec=self.duration_sec,
            desat_low=self.lowest_spo2,
            desat_drop_pct=self.desaturation_pct,
            pb_cs_flag="PB" if self.category == CAT_PERIODIC_BREATHING else "",
        )


@dataclass
class MesaXmlAnnotation:
    xml_format: str  # "profusion_xml" | "nsrr_xml"
    file_path: str
    epoch_length_sec: float
    stages: List[SleepEpoch]
    events: List[MesaScoredEvent]
    total_stage_duration_sec: float
    sleep_epoch_count: int
    stage_distribution: Dict[str, int]
    category_counts: Dict[str, int]
    error_codes: List[str] = field(default_factory=list)
    warning_codes: List[str] = field(default_factory=list)


def _child_text(node: ET.Element, tag: str) -> str:
    el = node.find(tag)
    if el is None or el.text is None:
        return ""
    return el.text.strip()


def _parse_optional_float(text: str) -> Optional[float]:
    if not text:
        return None
    try:
        return float(text)
    except ValueError:
        return None


def _normalize_stage(raw_stage: str) -> Tuple[str, str, bool]:
    key = raw_stage.strip().lower()
    if key in _STAGE_MAP:
        return _STAGE_MAP[key]
    if "|" in key:
        left, right = key.split("|", 1)
        if left.strip() in _STAGE_MAP:
            return _STAGE_MAP[left.strip()]
        if right.strip() in _STAGE_MAP:
            return _STAGE_MAP[right.strip()]
    return ("UNSCORED", "UNKNOWN", False)


def _classify_event_concept(raw_concept: str, raw_type: str = "") -> str:
    """Maps Profusion `<Name>` or NSRR `<EventConcept>` deterministically."""
    c_parts = [p.strip().lower() for p in raw_concept.split("|") if p.strip()]
    t_parts = [p.strip().lower() for p in raw_type.split("|") if p.strip()]
    joined = " ".join(c_parts)

    if any("stage" in t for t in t_parts) or joined in _STAGE_MAP:
        return CAT_STAGE

    # Order matters: check specific apnea subtypes and MESA `Unsure` tag explicitly
    if "obstructive apnea" in joined or "obstructive_apnea" in joined:
        return CAT_OBSTRUCTIVE_APNEA
    if "central apnea" in joined or "central_apnea" in joined:
        return CAT_CENTRAL_APNEA
    if "mixed apnea" in joined or "mixed_apnea" in joined:
        return CAT_MIXED_APNEA
    if "unsure" in c_parts or joined == "unsure":
        # CRITICAL MESA CONVENTION: >50% flow-reduction hypopnea tag
        return CAT_HYPOPNEA_GT50_UNSURE
    if "hypopnea" in joined:
        return CAT_HYPOPNEA_30_50
    if "periodic breathing" in joined or "cheyne" in joined:
        return CAT_PERIODIC_BREATHING
    if "spo2 artifact" in joined or "artifact" in joined:
        return CAT_SPO2_ARTIFACT
    if "spo2 desaturation" in joined or "desaturation" in joined:
        return CAT_SPO2_DESATURATION
    if "arousal" in joined:
        return CAT_AROUSAL
    return CAT_OTHER


def _tally_summary(
    stages: List[SleepEpoch],
    events: List[MesaScoredEvent],
) -> Tuple[float, int, Dict[str, int], Dict[str, int]]:
    total_dur = float(sum(ep.end_sec - ep.start_sec for ep in stages))
    sleep_cnt = sum(1 for ep in stages if ep.category == "SLEEP")
    stage_dist: Dict[str, int] = {}
    for ep in stages:
        stage_dist[ep.raw_code] = stage_dist.get(ep.raw_code, 0) + 1
    cat_counts: Dict[str, int] = {}
    for ev in events:
        cat_counts[ev.category] = cat_counts.get(ev.category, 0) + 1
    return total_dur, sleep_cnt, stage_dist, cat_counts


def parse_profusion_xml(xml_path: Path) -> MesaXmlAnnotation:
    """Parses Compumedics Profusion `<CMPStudyConfig>` XML."""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    if root.tag != "CMPStudyConfig":
        raise ValueError(f"Expected <CMPStudyConfig> root in {xml_path}, got <{root.tag}>")

    epoch_len = float(_child_text(root, "EpochLength") or "30")
    errors: List[str] = []
    warnings: List[str] = []
    if abs(epoch_len - 30.0) > 1e-6:
        warnings.append(f"MESA_WARN_NON_30S_EPOCH:{epoch_len}")

    stages: List[SleepEpoch] = []
    stages_el = root.find("SleepStages")
    if stages_el is not None:
        for idx, st_el in enumerate(stages_el.findall("SleepStage")):
            raw_val = (st_el.text or "").strip()
            code, cat, is_s34 = _normalize_stage(raw_val)
            s_sec = idx * epoch_len
            e_sec = (idx + 1) * epoch_len
            stages.append(
                SleepEpoch(
                    epoch_index=idx,
                    start_sec=s_sec,
                    end_sec=e_sec,
                    raw_code=code,
                    category=cat,
                    is_nrem_s34=is_s34,
                )
            )
    else:
        errors.append("MESA_ERR_MISSING_SLEEP_STAGES")

    events: List[MesaScoredEvent] = []
    events_el = root.find("ScoredEvents")
    if events_el is not None:
        for ev_el in events_el.findall("ScoredEvent"):
            name = _child_text(ev_el, "Name")
            start_f = _parse_optional_float(_child_text(ev_el, "Start"))
            dur_f = _parse_optional_float(_child_text(ev_el, "Duration"))
            if start_f is None or dur_f is None or dur_f <= 0.0:
                continue
            cat = _classify_event_concept(name, "")
            events.append(
                MesaScoredEvent(
                    category=cat,
                    raw_name=name,
                    raw_type="Profusion",
                    start_sec=start_f,
                    duration_sec=dur_f,
                    end_sec=start_f + dur_f,
                    signal_location=_child_text(ev_el, "Input"),
                    lowest_spo2=_parse_optional_float(_child_text(ev_el, "LowestSpO2")),
                    desaturation_pct=_parse_optional_float(_child_text(ev_el, "Desaturation")),
                )
            )
    events.sort(key=lambda e: (e.start_sec, e.end_sec))
    total_dur, sleep_cnt, stage_dist, cat_counts = _tally_summary(stages, events)
    if not stages:
        errors.append("MESA_ERR_EMPTY_STAGE_TIMELINE")

    return MesaXmlAnnotation(
        xml_format="profusion_xml",
        file_path=str(xml_path),
        epoch_length_sec=epoch_len,
        stages=stages,
        events=events,
        total_stage_duration_sec=total_dur,
        sleep_epoch_count=sleep_cnt,
        stage_distribution=stage_dist,
        category_counts=cat_counts,
        error_codes=errors,
        warning_codes=warnings,
    )


def parse_nsrr_xml(xml_path: Path) -> MesaXmlAnnotation:
    """Parses NSRR Harmonized `<PSGAnnotation>` XML (preserving `Hypopnea` and `Unsure`)."""
    tree = ET.parse(xml_path)
    root = tree.getroot()
    if root.tag != "PSGAnnotation":
        raise ValueError(f"Expected <PSGAnnotation> root in {xml_path}, got <{root.tag}>")

    epoch_len = float(_child_text(root, "EpochLength") or "30")
    errors: List[str] = []
    warnings: List[str] = []

    raw_stage_intervals: List[Tuple[float, float, str]] = []
    events: List[MesaScoredEvent] = []

    events_el = root.find("ScoredEvents")
    if events_el is not None:
        for ev_el in events_el.findall("ScoredEvent"):
            ev_type = _child_text(ev_el, "EventType")
            concept = _child_text(ev_el, "EventConcept")
            start_f = _parse_optional_float(_child_text(ev_el, "Start"))
            dur_f = _parse_optional_float(_child_text(ev_el, "Duration"))
            if start_f is None or dur_f is None or dur_f <= 0.0:
                continue

            cat = _classify_event_concept(concept, ev_type)
            if cat == CAT_STAGE:
                raw_stage_intervals.append((start_f, start_f + dur_f, concept))
            else:
                events.append(
                    MesaScoredEvent(
                        category=cat,
                        raw_name=concept,
                        raw_type=ev_type,
                        start_sec=start_f,
                        duration_sec=dur_f,
                        end_sec=start_f + dur_f,
                        signal_location=_child_text(ev_el, "SignalLocation"),
                        lowest_spo2=_parse_optional_float(_child_text(ev_el, "LowestSpO2")),
                        desaturation_pct=_parse_optional_float(_child_text(ev_el, "Desaturation")),
                    )
                )

    raw_stage_intervals.sort(key=lambda x: x[0])
    stages: List[SleepEpoch] = []
    epoch_idx = 0
    for s_sec, e_sec, concept in raw_stage_intervals:
        code, stage_cat, is_s34 = _normalize_stage(concept)
        # Split multi-epoch stage runs cleanly into epoch_length_sec epochs so Profusion & NSRR align 1:1
        cur = s_sec
        while cur + 1e-6 < e_sec:
            nxt = min(cur + epoch_len, e_sec)
            stages.append(
                SleepEpoch(
                    epoch_index=epoch_idx,
                    start_sec=cur,
                    end_sec=nxt,
                    raw_code=code,
                    category=stage_cat,
                    is_nrem_s34=is_s34,
                )
            )
            epoch_idx += 1
            cur = nxt

    events.sort(key=lambda e: (e.start_sec, e.end_sec))
    total_dur, sleep_cnt, stage_dist, cat_counts = _tally_summary(stages, events)
    if not stages:
        errors.append("MESA_ERR_EMPTY_STAGE_TIMELINE")

    return MesaXmlAnnotation(
        xml_format="nsrr_xml",
        file_path=str(xml_path),
        epoch_length_sec=epoch_len,
        stages=stages,
        events=events,
        total_stage_duration_sec=total_dur,
        sleep_epoch_count=sleep_cnt,
        stage_distribution=stage_dist,
        category_counts=cat_counts,
        error_codes=errors,
        warning_codes=warnings,
    )


def parse_mesa_xml(xml_path: Path) -> MesaXmlAnnotation:
    """Auto-detects root element (`<CMPStudyConfig>` vs `<PSGAnnotation>`) and dispatches."""
    tree = ET.parse(xml_path)
    tag = tree.getroot().tag
    if tag == "CMPStudyConfig":
        return parse_profusion_xml(xml_path)
    if tag == "PSGAnnotation":
        return parse_nsrr_xml(xml_path)
    raise ValueError(f"Unsupported MESA XML root tag <{tag}> in {xml_path}")


def compare_profusion_and_nsrr_xml(
    profusion: MesaXmlAnnotation,
    nsrr: MesaXmlAnnotation,
    time_tolerance_sec: float = 0.25,
) -> Dict[str, Any]:
    """
    Compares Compumedics Profusion XML against NSRR Harmonized XML on sleep epochs and
    canonical respiratory categories (especially `Hypopnea` vs `Unsure` preservation).
    """
    n_min = min(len(profusion.stages), len(nsrr.stages))
    stage_matches = sum(
        1
        for i in range(n_min)
        if profusion.stages[i].raw_code == nsrr.stages[i].raw_code
    )
    stage_mismatches = abs(len(profusion.stages) - len(nsrr.stages)) + (n_min - stage_matches)

    key_cats = (
        CAT_OBSTRUCTIVE_APNEA,
        CAT_CENTRAL_APNEA,
        CAT_MIXED_APNEA,
        CAT_HYPOPNEA_30_50,
        CAT_HYPOPNEA_GT50_UNSURE,
        CAT_PERIODIC_BREATHING,
        CAT_SPO2_ARTIFACT,
        CAT_SPO2_DESATURATION,
    )

    category_diff: Dict[str, Dict[str, Any]] = {}
    unmatched_events = 0
    for cat in key_cats:
        p_evs = [(e.start_sec, e.end_sec) for e in profusion.events if e.category == cat]
        n_evs = [(e.start_sec, e.end_sec) for e in nsrr.events if e.category == cat]
        used = [False] * len(n_evs)
        matched = 0
        for ps, pe in p_evs:
            found = False
            for j, (ns, ne) in enumerate(n_evs):
                if not used[j] and abs(ps - ns) <= time_tolerance_sec and abs(pe - ne) <= time_tolerance_sec:
                    used[j] = True
                    found = True
                    matched += 1
                    break
            if not found:
                unmatched_events += 1
        unmatched_events += sum(1 for u in used if not u)
        category_diff[cat] = {
            "profusion_count": len(p_evs),
            "nsrr_count": len(n_evs),
            "matched": matched,
        }

    equivalent = stage_mismatches == 0 and unmatched_events == 0
    return {
        "equivalent": equivalent,
        "profusion_epochs": len(profusion.stages),
        "nsrr_epochs": len(nsrr.stages),
        "stage_matches": stage_matches,
        "stage_mismatches": stage_mismatches,
        "unmatched_respiratory_events": unmatched_events,
        "category_comparison": category_diff,
    }
