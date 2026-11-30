"""
Dynamic EDF header scanner & label-alias validator for MESA Sleep PSGs.

Selects channels strictly by standardized EDF channel labels (never by hardcoded column index),
verifies native 1 Hz SpO2 & HR presence, logs OxStatus availability and auxiliary high-rate
channels (`DHR`, `Pleth`, `EKG`) without substituting auxiliary channels into primary Model C.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from scripts.qa.phase3d.ucddb_edf_reader import EdfChannelHeader, parse_clock_hms

SPO2_ALIASES: Tuple[str, ...] = ("SpO2", "SPO2", "SaO2", "SAO2", "O2Sat", "OSat")
HR_ALIASES: Tuple[str, ...] = ("HR", "HeartRate", "Heart Rate", "Pulse", "PR")
OXSTATUS_ALIASES: Tuple[str, ...] = ("OxStatus", "OXSTATUS", "Ox Status", "Oximetry Status", "SpO2 Status")
AUX_DHR_ALIASES: Tuple[str, ...] = ("DHR",)
AUX_PLETH_ALIASES: Tuple[str, ...] = ("Pleth", "PLETH", "Plethysmograph")
AUX_EKG_ALIASES: Tuple[str, ...] = ("EKG", "ECG")

VALID_SPO2_UNITS = {"%", "percent", "%spo2", "spo2%", "% sao2", ""}
VALID_HR_UNITS = {"bpm", "beats/min", "/min", "1/min", ""}


@dataclass(frozen=True)
class MesaEdfInventoryRecord:
    subject_id: str
    file_path: str
    header_valid: bool
    start_date: str
    start_time: str
    start_time_seconds: Optional[int]
    header_bytes: int
    num_records: int
    record_duration_seconds: float
    total_duration_seconds: float
    trailing_truncated_bytes: int
    channel_count: int
    spo2_label: Optional[str]
    hr_label: Optional[str]
    oxstatus_label: Optional[str]
    dhr_label: Optional[str]
    pleth_label: Optional[str]
    ekg_label: Optional[str]
    spo2_rate_hz: Optional[float]
    hr_rate_hz: Optional[float]
    oxstatus_rate_hz: Optional[float]
    spo2_unit: Optional[str]
    hr_unit: Optional[str]
    error_codes: List[str]
    warning_codes: List[str]
    all_labels: List[str]


def _match_alias(channels_by_lower: Dict[str, EdfChannelHeader], aliases: Sequence[str]) -> Optional[EdfChannelHeader]:
    for alias in aliases:
        hit = channels_by_lower.get(alias.strip().lower())
        if hit is not None:
            return hit
    return None


def inspect_edf_header(edf_path: Path, subject_id: Optional[str] = None) -> Tuple[MesaEdfInventoryRecord, Dict[str, EdfChannelHeader]]:
    """
    Reads EDF fixed + per-signal headers cleanly via stdlib binary parsing and validates
    MESA contract readiness without loading full sample payloads.
    """
    sid = subject_id or edf_path.stem
    errors: List[str] = []
    warnings: List[str] = []
    file_size = edf_path.stat().st_size

    with edf_path.open("rb") as f:
        hdr = f.read(256)
        if len(hdr) < 256:
            return (
                MesaEdfInventoryRecord(
                    subject_id=sid,
                    file_path=str(edf_path),
                    header_valid=False,
                    start_date="",
                    start_time="",
                    start_time_seconds=None,
                    header_bytes=len(hdr),
                    num_records=0,
                    record_duration_seconds=0.0,
                    total_duration_seconds=0.0,
                    trailing_truncated_bytes=0,
                    channel_count=0,
                    spo2_label=None,
                    hr_label=None,
                    oxstatus_label=None,
                    dhr_label=None,
                    pleth_label=None,
                    ekg_label=None,
                    spo2_rate_hz=None,
                    hr_rate_hz=None,
                    oxstatus_rate_hz=None,
                    spo2_unit=None,
                    hr_unit=None,
                    error_codes=["MESA_ERR_EDF_TRUNCATED_HEADER"],
                    warning_codes=[],
                    all_labels=[],
                ),
                {},
            )

        start_date = hdr[168:176].decode("ascii", errors="replace").strip()
        start_time = hdr[176:184].decode("ascii", errors="replace").strip()
        try:
            start_sec = parse_clock_hms(start_time, ".")
        except ValueError:
            start_sec = None
            warnings.append("MESA_WARN_UNPARSED_EDF_CLOCK")

        try:
            header_bytes = int(hdr[184:192].decode("ascii").strip())
            num_records_hdr = int(hdr[236:244].decode("ascii").strip())
            rec_dur = float(hdr[244:252].decode("ascii").strip())
            ns = int(hdr[252:256].decode("ascii").strip())
        except ValueError:
            return (
                MesaEdfInventoryRecord(
                    subject_id=sid,
                    file_path=str(edf_path),
                    header_valid=False,
                    start_date=start_date,
                    start_time=start_time,
                    start_time_seconds=start_sec,
                    header_bytes=0,
                    num_records=0,
                    record_duration_seconds=0.0,
                    total_duration_seconds=0.0,
                    trailing_truncated_bytes=0,
                    channel_count=0,
                    spo2_label=None,
                    hr_label=None,
                    oxstatus_label=None,
                    dhr_label=None,
                    pleth_label=None,
                    ekg_label=None,
                    spo2_rate_hz=None,
                    hr_rate_hz=None,
                    oxstatus_rate_hz=None,
                    spo2_unit=None,
                    hr_unit=None,
                    error_codes=["MESA_ERR_EDF_MALFORMED_NUMERIC_HEADER"],
                    warning_codes=warnings,
                    all_labels=[],
                ),
                {},
            )

        sig_hdr = f.read(256 * ns)
        if len(sig_hdr) < 256 * ns or ns <= 0 or rec_dur <= 0.0:
            return (
                MesaEdfInventoryRecord(
                    subject_id=sid,
                    file_path=str(edf_path),
                    header_valid=False,
                    start_date=start_date,
                    start_time=start_time,
                    start_time_seconds=start_sec,
                    header_bytes=header_bytes,
                    num_records=0,
                    record_duration_seconds=rec_dur,
                    total_duration_seconds=0.0,
                    trailing_truncated_bytes=0,
                    channel_count=ns,
                    spo2_label=None,
                    hr_label=None,
                    oxstatus_label=None,
                    dhr_label=None,
                    pleth_label=None,
                    ekg_label=None,
                    spo2_rate_hz=None,
                    hr_rate_hz=None,
                    oxstatus_rate_hz=None,
                    spo2_unit=None,
                    hr_unit=None,
                    error_codes=["MESA_ERR_EDF_TRUNCATED_SIGNAL_HEADER"],
                    warning_codes=warnings,
                    all_labels=[],
                ),
                {},
            )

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

    channels_by_idx: Dict[str, EdfChannelHeader] = {}
    channels_by_lower: Dict[str, EdfChannelHeader] = {}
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
        channels_by_idx[ch.label] = ch
        key = ch.label.strip().lower()
        if key in channels_by_lower and key != "":
            warnings.append(f"MESA_WARN_DUPLICATE_CHANNEL_{ch.label}")
        else:
            channels_by_lower[key] = ch

    record_bytes = sum(sprs) * 2
    payload_bytes = max(0, file_size - header_bytes)
    complete_records = payload_bytes // record_bytes if record_bytes > 0 else 0
    trailing_bytes = payload_bytes % record_bytes if record_bytes > 0 else payload_bytes
    num_records = min(num_records_hdr, complete_records) if num_records_hdr >= 0 else complete_records
    total_duration = float(num_records) * rec_dur

    if num_records <= 0:
        errors.append("MESA_ERR_EDF_ZERO_RECORDS")

    spo2_ch = _match_alias(channels_by_lower, SPO2_ALIASES)
    hr_ch = _match_alias(channels_by_lower, HR_ALIASES)
    ox_ch = _match_alias(channels_by_lower, OXSTATUS_ALIASES)
    dhr_ch = _match_alias(channels_by_lower, AUX_DHR_ALIASES)
    pleth_ch = _match_alias(channels_by_lower, AUX_PLETH_ALIASES)
    ekg_ch = _match_alias(channels_by_lower, AUX_EKG_ALIASES)

    if spo2_ch is None:
        errors.append("MESA_MISSING_REQUIRED_CHANNEL_SPO2")
    else:
        if abs(spo2_ch.sampling_rate_hz - 1.0) > 1e-6:
            errors.append("MESA_UNSUPPORTED_SAMPLING_RATE_SPO2")
        if spo2_ch.physical_dimension.strip().lower() not in VALID_SPO2_UNITS:
            warnings.append(f"MESA_WARN_UNEXPECTED_SPO2_UNIT:{spo2_ch.physical_dimension}")
        if spo2_ch.digital_max == spo2_ch.digital_min:
            errors.append("MESA_ERR_DEGENERATE_SPO2_SCALE")

    if hr_ch is None:
        errors.append("MESA_MISSING_REQUIRED_CHANNEL_HR")
    else:
        if abs(hr_ch.sampling_rate_hz - 1.0) > 1e-6:
            errors.append("MESA_UNSUPPORTED_SAMPLING_RATE_HR")
        if hr_ch.physical_dimension.strip().lower() not in VALID_HR_UNITS:
            warnings.append(f"MESA_WARN_UNEXPECTED_HR_UNIT:{hr_ch.physical_dimension}")
        if hr_ch.digital_max == hr_ch.digital_min:
            errors.append("MESA_ERR_DEGENERATE_HR_SCALE")

    if ox_ch is None:
        warnings.append("MESA_WARN_MISSING_OPTIONAL_OXSTATUS")
    elif abs(ox_ch.sampling_rate_hz - 1.0) > 1e-6:
        warnings.append("MESA_WARN_OXSTATUS_NON_1HZ")

    if trailing_bytes > 0:
        warnings.append("MESA_WARN_EDF_TRAILING_TRUNCATION")

    inv = MesaEdfInventoryRecord(
        subject_id=sid,
        file_path=str(edf_path),
        header_valid=len(errors) == 0,
        start_date=start_date,
        start_time=start_time,
        start_time_seconds=start_sec,
        header_bytes=header_bytes,
        num_records=num_records,
        record_duration_seconds=rec_dur,
        total_duration_seconds=total_duration,
        trailing_truncated_bytes=trailing_bytes,
        channel_count=ns,
        spo2_label=spo2_ch.label if spo2_ch else None,
        hr_label=hr_ch.label if hr_ch else None,
        oxstatus_label=ox_ch.label if ox_ch else None,
        dhr_label=dhr_ch.label if dhr_ch else None,
        pleth_label=pleth_ch.label if pleth_ch else None,
        ekg_label=ekg_ch.label if ekg_ch else None,
        spo2_rate_hz=spo2_ch.sampling_rate_hz if spo2_ch else None,
        hr_rate_hz=hr_ch.sampling_rate_hz if hr_ch else None,
        oxstatus_rate_hz=ox_ch.sampling_rate_hz if ox_ch else None,
        spo2_unit=spo2_ch.physical_dimension if spo2_ch else None,
        hr_unit=hr_ch.physical_dimension if hr_ch else None,
        error_codes=errors,
        warning_codes=warnings,
        all_labels=labels,
    )
    return inv, channels_by_idx


def scan_mesa_edf_directory(edf_dir: Path) -> Dict[str, Any]:
    """
    Scans a local MESA `edfs/` directory without hardcoding indices or assuming access.
    Returns `MESA_ACCESS_NOT_GRANTED` status if directory does not exist or has zero EDFs.
    """
    if not edf_dir.exists() or not edf_dir.is_dir():
        return {
            "status": "MESA_ACCESS_NOT_GRANTED",
            "edf_dir": str(edf_dir),
            "edf_count": 0,
            "valid_count": 0,
            "invalid_count": 0,
            "records": [],
        }

    edf_files = sorted(edf_dir.glob("*.edf"))
    if not edf_files:
        return {
            "status": "MESA_ACCESS_NOT_GRANTED",
            "edf_dir": str(edf_dir),
            "edf_count": 0,
            "valid_count": 0,
            "invalid_count": 0,
            "records": [],
        }

    records: List[Dict[str, Any]] = []
    valid = 0
    invalid = 0
    for path in edf_files:
        inv, _ = inspect_edf_header(path)
        if inv.header_valid:
            valid += 1
        else:
            invalid += 1
        records.append(asdict(inv))

    return {
        "status": "INVENTORY_READY",
        "edf_dir": str(edf_dir),
        "edf_count": len(edf_files),
        "valid_count": valid,
        "invalid_count": invalid,
        "records": records,
    }
