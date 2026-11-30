"""
UCDDB `_stage.txt` and `_respevt.txt` parser reproducing Phase 7 target rules.
Includes explicit separation of Obstructive-only, All A+H, Central/Mixed, PB EVENT, and POSSIBLE annotations.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

from .ucddb_edf_reader import parse_clock_hms


# PhysioNet UCDDB codebook + verified empirical observation of stage code '8'
UCDDB_SLEEP_CODES = {"1", "2", "3", "4", "5"}
UCDDB_WAKE_CODES = {"0"}
UCDDB_UNKNOWN_CODES = {"6", "7", "8"}

OBSTRUCTIVE_AH_TYPES = {"APNEA-O", "HYP-O"}
CENTRAL_MIXED_AH_TYPES = {"APNEA-C", "HYP-C", "APNEA-M", "HYP-M"}
ALL_AH_TYPES = OBSTRUCTIVE_AH_TYPES | CENTRAL_MIXED_AH_TYPES
NON_AH_BORDERLINE_TYPES = {"PB", "POSSIBLE"}


@dataclass(frozen=True)
class SleepEpoch:
    epoch_index: int
    start_sec: float
    end_sec: float
    raw_code: str
    category: str  # SLEEP | WAKE | UNKNOWN
    is_nrem_s34: bool


@dataclass(frozen=True)
class RespEvent:
    event_index: int
    clock_str: str
    raw_type: str
    start_sec: float
    end_sec: float
    duration_sec: float
    desat_low: float | None
    desat_drop_pct: float | None
    pb_cs_flag: str


def parse_ucddb_stages(stage_path: Path, edf_total_seconds: float) -> Tuple[List[SleepEpoch], Dict[str, int]]:
    lines = [l.strip() for l in stage_path.read_text(encoding="utf-8", errors="replace").splitlines() if l.strip()]
    epochs: List[SleepEpoch] = []
    counts: Dict[str, int] = {}
    for idx, code in enumerate(lines):
        counts[code] = counts.get(code, 0) + 1
        s0 = float(idx) * 30.0
        s1 = s0 + 30.0
        if code in UCDDB_SLEEP_CODES:
            cat = "SLEEP"
        elif code in UCDDB_WAKE_CODES:
            cat = "WAKE"
        else:
            cat = "UNKNOWN"
        epochs.append(
            SleepEpoch(
                epoch_index=idx,
                start_sec=s0,
                end_sec=s1,
                raw_code=code,
                category=cat,
                is_nrem_s34=(code in {"4", "5"}),
            )
        )
    # Any trailing span beyond len(lines)*30 is automatically treated as UNKNOWN in window partitioner
    counts["_trailing_unscored_seconds"] = int(max(0, round(edf_total_seconds - len(lines) * 30.0)))
    return epochs, counts


def parse_ucddb_respevents(respevt_path: Path, edf_start_seconds: int) -> Tuple[List[RespEvent], Dict[str, int]]:
    raw_lines = respevt_path.read_text(encoding="latin1").splitlines()
    events: List[RespEvent] = []
    type_counts: Dict[str, int] = {}

    for line in raw_lines:
        m = re.match(r"^\s*(\d{2}:\d{2}:\d{2})\s+(.+?)\s*$", line)
        if not m:
            continue
        clock_str = m.group(1)
        tail = line[m.start(2) :]
        # Fixed/structured parse covering 'PB EVENT  PB  14 ...' as well as 'APNEA-O  15 ...'
        pb_flag = ""
        if tail.startswith("PB EVENT"):
            etype = "PB"
            rest = tail[len("PB EVENT") :].strip()
            parts = rest.split()
            if parts and parts[0] == "PB":
                pb_flag = "PB"
                parts = parts[1:]
        else:
            parts = tail.split()
            etype = parts[0]
            parts = parts[1:]
            if parts and parts[0] in {"T", "E", "PB"}:
                pb_flag = parts[0]
                parts = parts[1:]

        if not parts:
            continue
        dur = float(parts[0])
        desat_low = None
        desat_drop = None
        floats_found: List[float] = []
        for tk in parts[1:]:
            if tk in {"+", "-"}:
                break
            try:
                floats_found.append(float(tk))
            except ValueError:
                break
        if len(floats_found) >= 1:
            desat_low = floats_found[0]
        if len(floats_found) >= 2:
            desat_drop = floats_found[1]

        ev_clock_sec = parse_clock_hms(clock_str, ":")
        rel_start = float(ev_clock_sec - edf_start_seconds)
        if rel_start < -1800.0:
            rel_start += 86400.0
        rel_end = rel_start + dur

        type_counts[etype] = type_counts.get(etype, 0) + 1
        events.append(
            RespEvent(
                event_index=len(events),
                clock_str=clock_str,
                raw_type=etype,
                start_sec=rel_start,
                end_sec=rel_end,
                duration_sec=dur,
                desat_low=desat_low,
                desat_drop_pct=desat_drop,
                pb_cs_flag=pb_flag,
            )
        )

    events.sort(key=lambda e: e.start_sec)
    return events, type_counts
