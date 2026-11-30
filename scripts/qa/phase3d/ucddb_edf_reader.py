"""
Dynamic EDF reader for UCDDB `.rec` PSG files (stdlib struct + numpy, zero external EDF deps).
Selects channels strictly by exact EDF label (`SpO2`, `Pulse`, `ECG`), never by hardcoded index.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np


@dataclass(frozen=True)
class EdfChannelHeader:
    index: int
    label: str
    transducer: str
    physical_dimension: str
    physical_min: float
    physical_max: float
    digital_min: int
    digital_max: int
    prefiltering: str
    samples_per_record: int
    sampling_rate_hz: float


@dataclass
class UcddbRecording:
    subject_id: str
    file_path: Path
    start_date: str
    start_time: str
    start_time_seconds: int
    header_bytes: int
    num_records: int
    record_duration_seconds: float
    total_duration_seconds: float
    channels: Dict[str, EdfChannelHeader]
    signals: Dict[str, np.ndarray]
    trailing_truncated_bytes: int


def parse_clock_hms(text: str, sep: str) -> int:
    parts = text.strip().split(sep)
    if len(parts) != 3:
        raise ValueError(f"Invalid H{sep}M{sep}S clock string: {text!r}")
    h, m, s = int(parts[0]), int(parts[1]), int(parts[2])
    return h * 3600 + m * 60 + s


def read_ucddb_edf(
    rec_path: Path,
    required_labels: Tuple[str, ...] = ("SpO2", "Pulse", "ECG"),
) -> UcddbRecording:
    """Reads header and requested physical signal arrays from a UCDDB `.rec` EDF file."""
    file_size = rec_path.stat().st_size
    with rec_path.open("rb") as f:
        hdr = f.read(256)
        if len(hdr) < 256:
            raise ValueError(f"Truncated EDF main header in {rec_path}")

        start_date = hdr[168:176].decode("ascii", errors="replace").strip()
        start_time = hdr[176:184].decode("ascii", errors="replace").strip()
        header_bytes = int(hdr[184:192].decode("ascii").strip())
        num_records_hdr = int(hdr[236:244].decode("ascii").strip())
        rec_dur = float(hdr[244:252].decode("ascii").strip())
        ns = int(hdr[252:256].decode("ascii").strip())

        sig_hdr = f.read(256 * ns)
        if len(sig_hdr) < 256 * ns:
            raise ValueError(f"Truncated EDF signal header in {rec_path}")

        def _fld(offset: int, width: int) -> List[str]:
            return [
                sig_hdr[offset + i * width : offset + (i + 1) * width].decode("latin1").strip()
                for i in range(ns)
            ]

        labels = _fld(0, 16)
        transducers = _fld(16 * ns, 80)
        dims = _fld(96 * ns, 8)
        pmins = [float(x) for x in _fld(104 * ns, 8)]
        pmaxs = [float(x) for x in _fld(112 * ns, 8)]
        dmins = [int(x) for x in _fld(120 * ns, 8)]
        dmaxs = [int(x) for x in _fld(128 * ns, 8)]
        prefilters = _fld(136 * ns, 80)
        sprs = [int(x) for x in _fld(216 * ns, 8)]

        channels: Dict[str, EdfChannelHeader] = {}
        for i in range(ns):
            ch = EdfChannelHeader(
                index=i,
                label=labels[i],
                transducer=transducers[i],
                physical_dimension=dims[i],
                physical_min=pmins[i],
                physical_max=pmaxs[i],
                digital_min=dmins[i],
                digital_max=dmaxs[i],
                prefiltering=prefilters[i],
                samples_per_record=sprs[i],
                sampling_rate_hz=float(sprs[i]) / rec_dur,
            )
            if ch.label in channels:
                raise ValueError(f"Duplicate EDF label {ch.label!r} in {rec_path}")
            channels[ch.label] = ch

        for req in required_labels:
            if req not in channels:
                raise KeyError(f"Missing required channel {req!r} in {rec_path}; found {labels}")

        record_bytes = sum(sprs) * 2
        payload_bytes = max(0, file_size - header_bytes)
        complete_records = payload_bytes // record_bytes
        trailing_bytes = payload_bytes % record_bytes
        num_records = min(num_records_hdr, complete_records) if num_records_hdr >= 0 else complete_records

        offsets_samples = [0] * ns
        running = 0
        for i, sp in enumerate(sprs):
            offsets_samples[i] = running
            running += sp

        selected_headers = [channels[lbl] for lbl in required_labels]
        out_arrays: Dict[str, np.ndarray] = {
            ch.label: np.empty(num_records * ch.samples_per_record, dtype=np.float64)
            for ch in selected_headers
        }
        scales = {
            ch.label: (ch.physical_max - ch.physical_min) / float(ch.digital_max - ch.digital_min)
            for ch in selected_headers
        }

        f.seek(header_bytes)
        raw_payload = f.read(num_records * record_bytes)
        rec_i16 = np.frombuffer(raw_payload, dtype="<i2").reshape(num_records, sum(sprs))

        for ch in selected_headers:
            s0 = offsets_samples[ch.index]
            s1 = s0 + ch.samples_per_record
            dig = rec_i16[:, s0:s1].reshape(-1).astype(np.float64)
            out_arrays[ch.label][:] = (dig - ch.digital_min) * scales[ch.label] + ch.physical_min

    return UcddbRecording(
        subject_id=rec_path.stem,
        file_path=rec_path,
        start_date=start_date,
        start_time=start_time,
        start_time_seconds=parse_clock_hms(start_time, "."),
        header_bytes=header_bytes,
        num_records=num_records,
        record_duration_seconds=rec_dur,
        total_duration_seconds=float(num_records) * rec_dur,
        channels=channels,
        signals=out_arrays,
        trailing_truncated_bytes=trailing_bytes,
    )
