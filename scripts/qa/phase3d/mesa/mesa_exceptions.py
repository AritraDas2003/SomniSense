"""
Pre-registered deterministic MESA Sleep data-exception and integrity policy.

Policy decisions are fixed BEFORE any MESA prediction or model evaluation occurs so that
documented NSRR recording exceptions (`0718`, `1013`, `2934`, `1738`, `6476`) and alignment/
integrity anomalies are handled deterministically without post-hoc bias.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Optional

MESA_EXCEPTION_POLICY_VERSION = "phase3d_c_mesa_policy:1.0.0"
DEFAULT_DURATION_TOLERANCE_SEC = 60.0


@dataclass(frozen=True)
class DocumentedSubjectRule:
    subject_id: str
    nsrr_issue_category: str
    default_action: str  # INCLUDE_IF_INTEGRITY_PASSES | EXCLUDE_PRIMARY_SENSITIVITY_ONLY
    exclude_from_primary: bool
    include_in_sensitivity: bool
    rationale: str


# Pre-registered exception registry matching Section 12 of Phase 3D-C protocol
PRE_REGISTERED_SUBJECT_RULES: Dict[str, DocumentedSubjectRule] = {
    "0718": DocumentedSubjectRule(
        subject_id="0718",
        nsrr_issue_category="EDF checksum / download integrity verification note",
        default_action="VERIFY_INTEGRITY_AND_RETAIN_IF_VALID",
        exclude_from_primary=False,
        include_in_sensitivity=True,
        rationale=(
            "Retain in primary cohort if post-download SHA-256/header checksum, 1 Hz SpO2/HR presence, "
            "and EDF-vs-XML duration alignment pass; exclude with audit code MESA_ERR_INTEGRITY only if corrupt."
        ),
    ),
    "1013": DocumentedSubjectRule(
        subject_id="1013",
        nsrr_issue_category="NSRR EDF/XML tracking & export alignment verification",
        default_action="VERIFY_ALIGNMENT_AND_RETAIN_IF_VALID",
        exclude_from_primary=False,
        include_in_sensitivity=True,
        rationale=(
            "Verify EDF physical duration vs XML sleep-stage span (|EDF_dur - XML_stage_dur| <= 60s) and "
            "channel presence; quarantine via MESA_ERR_ALIGNMENT if discrepancy exceeds tolerance."
        ),
    ),
    "2934": DocumentedSubjectRule(
        subject_id="2934",
        nsrr_issue_category="NSRR EDF/XML tracking & export alignment verification",
        default_action="VERIFY_ALIGNMENT_AND_RETAIN_IF_VALID",
        exclude_from_primary=False,
        include_in_sensitivity=True,
        rationale=(
            "Verify EDF physical duration vs XML sleep-stage span (|EDF_dur - XML_stage_dur| <= 60s) and "
            "channel presence; quarantine via MESA_ERR_ALIGNMENT if discrepancy exceeds tolerance."
        ),
    ),
    "1738": DocumentedSubjectRule(
        subject_id="1738",
        nsrr_issue_category="NSRR documented TST / scoring file discrepancy",
        default_action="EXCLUDE_PRIMARY_SENSITIVITY_ONLY",
        exclude_from_primary=True,
        include_in_sensitivity=True,
        rationale=(
            "Pre-registered exclusion from primary confirmatory denominator due to NSRR-documented "
            "total sleep time (TST) / XML scoring discrepancy; evaluated separately in exception sensitivity analysis."
        ),
    ),
    "6476": DocumentedSubjectRule(
        subject_id="6476",
        nsrr_issue_category="NSRR documented TST / scoring file discrepancy",
        default_action="EXCLUDE_PRIMARY_SENSITIVITY_ONLY",
        exclude_from_primary=True,
        include_in_sensitivity=True,
        rationale=(
            "Pre-registered exclusion from primary confirmatory denominator due to NSRR-documented "
            "total sleep time (TST) / XML scoring discrepancy; evaluated separately in exception sensitivity analysis."
        ),
    ),
}


@dataclass
class RecordingExceptionDecision:
    subject_id: str
    decision: str  # INCLUDE_PRIMARY | EXCLUDE_PRIMARY_SENSITIVITY | EXCLUDE_UNUSABLE
    exclude_from_primary: bool
    include_in_sensitivity: bool
    documented_rule_applied: Optional[str]
    audit_codes: List[str]
    edf_duration_sec: float
    xml_stage_duration_sec: float
    duration_diff_sec: float
    trailing_truncated_bytes: int
    notes: List[str]


def normalize_mesa_subject_id(raw_id: str) -> str:
    """Normalizes `mesa-sleep-0718` or `718` into canonical 4-digit string `0718` when numeric."""
    s = raw_id.strip()
    for prefix in ("mesa-sleep-", "mesa_"):
        if s.lower().startswith(prefix):
            s = s[len(prefix) :]
            break
    for suffix in (".edf", ".xml", "-profusion.xml", "-nsrr.xml"):
        if s.lower().endswith(suffix):
            s = s[: -len(suffix)]
    if s.isdigit() and len(s) < 4:
        return s.zfill(4)
    return s


def evaluate_recording_policy(
    subject_id: str,
    edf_ok: bool,
    edf_error_codes: List[str],
    edf_duration_sec: float,
    trailing_truncated_bytes: int,
    xml_ok: bool,
    xml_error_codes: List[str],
    xml_stage_duration_sec: float,
    sleep_epoch_count: int,
    duration_tolerance_sec: float = DEFAULT_DURATION_TOLERANCE_SEC,
) -> RecordingExceptionDecision:
    """Applies pre-registered MESA exception and structural-integrity rules deterministically."""
    sid = normalize_mesa_subject_id(subject_id)
    rule = PRE_REGISTERED_SUBJECT_RULES.get(sid)
    audit_codes: List[str] = []
    notes: List[str] = []

    if not edf_ok:
        audit_codes.extend(edf_error_codes or ["MESA_ERR_EDF_INVALID"])
    if not xml_ok:
        audit_codes.extend(xml_error_codes or ["MESA_ERR_XML_INVALID"])
    if trailing_truncated_bytes > 0:
        audit_codes.append("MESA_WARN_EDF_TRAILING_TRUNCATION")
        notes.append(f"EDF payload has {trailing_truncated_bytes} trailing bytes; reading complete records only.")

    dur_diff = abs(float(edf_duration_sec) - float(xml_stage_duration_sec))
    if xml_ok and edf_ok:
        if xml_stage_duration_sec <= 0.0:
            audit_codes.append("MESA_ERR_NO_STAGE_TIMELINE")
        elif dur_diff > duration_tolerance_sec:
            audit_codes.append("MESA_ERR_ALIGNMENT_MISMATCH")
            notes.append(
                f"EDF duration ({edf_duration_sec:.1f}s) vs XML stage duration ({xml_stage_duration_sec:.1f}s) "
                f"differs by {dur_diff:.1f}s (> {duration_tolerance_sec:.1f}s tolerance)."
            )
        if sleep_epoch_count == 0:
            audit_codes.append("MESA_ERR_ZERO_SLEEP_EPOCHS")

    fatal_codes = {
        c
        for c in audit_codes
        if c.startswith("MESA_ERR_")
    }

    if fatal_codes:
        return RecordingExceptionDecision(
            subject_id=sid,
            decision="EXCLUDE_UNUSABLE",
            exclude_from_primary=True,
            include_in_sensitivity=False,
            documented_rule_applied=rule.default_action if rule else None,
            audit_codes=sorted(set(audit_codes)),
            edf_duration_sec=round(float(edf_duration_sec), 3),
            xml_stage_duration_sec=round(float(xml_stage_duration_sec), 3),
            duration_diff_sec=round(dur_diff, 3),
            trailing_truncated_bytes=int(trailing_truncated_bytes),
            notes=notes,
        )

    if rule is not None and rule.exclude_from_primary:
        audit_codes.append(f"MESA_PREREG_EXCLUDED_{sid}")
        notes.append(rule.rationale)
        return RecordingExceptionDecision(
            subject_id=sid,
            decision="EXCLUDE_PRIMARY_SENSITIVITY",
            exclude_from_primary=True,
            include_in_sensitivity=rule.include_in_sensitivity,
            documented_rule_applied=rule.default_action,
            audit_codes=sorted(set(audit_codes)),
            edf_duration_sec=round(float(edf_duration_sec), 3),
            xml_stage_duration_sec=round(float(xml_stage_duration_sec), 3),
            duration_diff_sec=round(dur_diff, 3),
            trailing_truncated_bytes=int(trailing_truncated_bytes),
            notes=notes,
        )

    if rule is not None:
        audit_codes.append(f"MESA_PREREG_VERIFIED_{sid}")
        notes.append(rule.rationale)

    return RecordingExceptionDecision(
        subject_id=sid,
        decision="INCLUDE_PRIMARY",
        exclude_from_primary=False,
        include_in_sensitivity=True,
        documented_rule_applied=rule.default_action if rule else None,
        audit_codes=sorted(set(audit_codes)),
        edf_duration_sec=round(float(edf_duration_sec), 3),
        xml_stage_duration_sec=round(float(xml_stage_duration_sec), 3),
        duration_diff_sec=round(dur_diff, 3),
        trailing_truncated_bytes=int(trailing_truncated_bytes),
        notes=notes,
    )


def export_policy_manifest() -> Dict[str, Any]:
    return {
        "policy_version": MESA_EXCEPTION_POLICY_VERSION,
        "duration_tolerance_seconds": DEFAULT_DURATION_TOLERANCE_SEC,
        "documented_rules": {k: asdict(v) for k, v in PRE_REGISTERED_SUBJECT_RULES.items()},
    }
