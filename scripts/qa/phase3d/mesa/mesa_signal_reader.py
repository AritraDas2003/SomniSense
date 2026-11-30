"""
Native 1 Hz EDF signal reader and non-destructive Model C sanitizer for MESA Sleep PSGs.

Selects `SpO2`, `HR`, and optional `OxStatus` purely via dynamic header alias inspection,
decodes EDF `<i2` records cleanly with zero hardcoded indices, and applies the unmodified
frozen `classify_spo2_reading` & `classify_hr_reading` sanitization contract while tracking
`OxStatus` masks separately without altering raw values.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np

from app.signal_processing import (
    CHANNEL_STATUS_MISSING,
    classify_hr_reading,
    classify_spo2_reading,
)

from .mesa_edf_inventory import MesaEdfInventoryRecord, inspect_edf_header
from .mesa_oxstatus_parser import OxStatusAuditSummary, parse_oxstatus_array


@dataclass
class MesaPreparedSignals:
    subject_id: str
    inventory: MesaEdfInventoryRecord
    raw_spo2_1hz: np.ndarray
    raw_hr_1hz: np.ndarray
    raw_oxstatus_1hz: Optional[np.ndarray]
    spo2_1hz: np.ndarray
    hr_1hz: np.ndarray
    spo2_statuses: List[str]
    hr_statuses: List[str]
    oxstatus_audit: OxStatusAuditSummary
    branch_name: str = "raw_native_1hz_strict"

    def make_oxstatus_masked_branch(self, mask_marginal: bool = False) -> "MesaPreparedSignals":
        """Returns a non-destructive copy masking `OxStatus` flagged seconds as MISSING."""
        if not self.oxstatus_audit.present:
            return self
        bad = (
            self.oxstatus_audit.marginal_or_poor_mask
            if mask_marginal
            else self.oxstatus_audit.poor_or_invalid_mask
        )
        new_spo2 = self.spo2_1hz.copy()
        new_hr = self.hr_1hz.copy()
        new_s_stat = list(self.spo2_statuses)
        new_h_stat = list(self.hr_statuses)
        for i in np.flatnonzero(bad):
            idx = int(i)
            new_spo2[idx] = np.nan
            new_hr[idx] = np.nan
            new_s_stat[idx] = CHANNEL_STATUS_MISSING
            new_h_stat[idx] = CHANNEL_STATUS_MISSING
        return MesaPreparedSignals(
            subject_id=self.subject_id,
            inventory=self.inventory,
            raw_spo2_1hz=self.raw_spo2_1hz,
            raw_hr_1hz=self.raw_hr_1hz,
            raw_oxstatus_1hz=self.raw_oxstatus_1hz,
            spo2_1hz=new_spo2,
            hr_1hz=new_hr,
            spo2_statuses=new_s_stat,
            hr_statuses=new_h_stat,
            oxstatus_audit=self.oxstatus_audit,
            branch_name="oxstatus_marginal_masked" if mask_marginal else "oxstatus_poor2_masked",
        )


def read_mesa_1hz_signals(edf_path: Path, subject_id: Optional[str] = None) -> MesaPreparedSignals:
    """
    Reads native 1 Hz SpO2, HR, and optional OxStatus channels dynamically from a MESA EDF file.
    Raises `ValueError` with explicit inventory error codes if required 1 Hz channels are absent.
    """
    inv, ch_map = inspect_edf_header(edf_path, subject_id=subject_id)
    if not inv.header_valid or inv.spo2_label is None or inv.hr_label is None:
        raise ValueError(f"EDF header invalid for {edf_path}: {inv.error_codes}")

    selected = [ch_map[inv.spo2_label], ch_map[inv.hr_label]]
    if inv.oxstatus_label is not None and abs((inv.oxstatus_rate_hz or 0.0) - 1.0) <= 1e-6:
        selected.append(ch_map[inv.oxstatus_label])

    sprs = [ch_map[lbl].samples_per_record for lbl in inv.all_labels]
    total_spr = sum(sprs)
    offsets: List[int] = []
    running = 0
    for sp in sprs:
        offsets.append(running)
        running += sp

    record_bytes = total_spr * 2
    n_rec = inv.num_records
    with edf_path.open("rb") as f:
        f.seek(inv.header_bytes)
        payload = f.read(n_rec * record_bytes)

    rec_i16 = np.frombuffer(payload, dtype="<i2").reshape(n_rec, total_spr)

    extracted: Dict[str, np.ndarray] = {}
    for ch in selected:
        s0 = offsets[ch.index]
        s1 = s0 + ch.samples_per_record
        scale = (ch.physical_max - ch.physical_min) / float(ch.digital_max - ch.digital_min)
        dig = rec_i16[:, s0:s1].reshape(-1).astype(np.float64)
        extracted[ch.label] = (dig - ch.digital_min) * scale + ch.physical_min

    raw_spo2 = extracted[inv.spo2_label]
    raw_hr = extracted[inv.hr_label]
    raw_ox = extracted[inv.oxstatus_label] if inv.oxstatus_label in extracted else None

    n = min(len(raw_spo2), len(raw_hr))
    raw_spo2 = raw_spo2[:n]
    raw_hr = raw_hr[:n]
    if raw_ox is not None:
        raw_ox = raw_ox[:n]

    spo2_clean = np.full(n, np.nan, dtype=np.float64)
    hr_clean = np.full(n, np.nan, dtype=np.float64)
    spo2_statuses: List[str] = [CHANNEL_STATUS_MISSING] * n
    hr_statuses: List[str] = [CHANNEL_STATUS_MISSING] * n

    for i in range(n):
        sv, ss = classify_spo2_reading(float(raw_spo2[i]))
        if sv is not None:
            spo2_clean[i] = sv
        spo2_statuses[i] = ss

        hv, hs = classify_hr_reading(float(raw_hr[i]))
        if hv is not None:
            hr_clean[i] = hv
        hr_statuses[i] = hs

    ox_audit = parse_oxstatus_array(raw_ox, expected_length=n)
    return MesaPreparedSignals(
        subject_id=inv.subject_id,
        inventory=inv,
        raw_spo2_1hz=raw_spo2,
        raw_hr_1hz=raw_hr,
        raw_oxstatus_1hz=raw_ox,
        spo2_1hz=spo2_clean,
        hr_1hz=hr_clean,
        spo2_statuses=spo2_statuses,
        hr_statuses=hr_statuses,
        oxstatus_audit=ox_audit,
    )
