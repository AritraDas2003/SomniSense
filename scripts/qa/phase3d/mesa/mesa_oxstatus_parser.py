"""
Non-destructive OxStatus parser and telemetry cross-audit helper for MESA Sleep PSGs.

Documented Nonin/Compumedics Somte `OxStatus` discrete codes in MESA:
- `0`: Normal / valid finger oximeter lock
- `1`: Marginal / searching quality
- `2`: Poor / flat / dislodged finger plethysmograph

According to MESA Sleep Reading Center documentation, `OxStatus` can occasionally be
overly conservative or proprietary; therefore, raw `SpO2` / `HR` signals MUST NEVER be
mutated or dropped solely due to `OxStatus`. Instead, `OxStatus` is audited as an
independent non-destructive mask for cross-tabulation with Phase 3B SQE and sensitivity runs.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional

import numpy as np


@dataclass
class OxStatusAuditSummary:
    present: bool
    total_samples: int
    valid_good_0_count: int
    marginal_1_count: int
    poor_2_count: int
    other_or_nan_count: int
    poor_or_invalid_mask: np.ndarray  # True when OxStatus == 2 (discrete poor)
    marginal_or_poor_mask: np.ndarray  # True when OxStatus >= 1 or NaN


def parse_oxstatus_array(
    oxstatus_raw: Optional[np.ndarray],
    expected_length: int,
) -> OxStatusAuditSummary:
    """
    Summarizes discrete `OxStatus` codes non-destructively without altering physiological arrays.
    """
    if oxstatus_raw is None:
        empty_mask = np.zeros(expected_length, dtype=bool)
        return OxStatusAuditSummary(
            present=False,
            total_samples=expected_length,
            valid_good_0_count=0,
            marginal_1_count=0,
            poor_2_count=0,
            other_or_nan_count=expected_length,
            poor_or_invalid_mask=empty_mask,
            marginal_or_poor_mask=empty_mask.copy(),
        )

    arr = np.asarray(oxstatus_raw, dtype=np.float64)
    if len(arr) != expected_length:
        padded = np.full(expected_length, np.nan, dtype=np.float64)
        n_copy = min(len(arr), expected_length)
        padded[:n_copy] = arr[:n_copy]
        arr = padded

    is_finite = np.isfinite(arr)
    rounded = np.where(is_finite, np.rint(arr), -999.0)
    near_int = is_finite & (np.abs(arr - rounded) <= 0.15)

    good_0 = near_int & (rounded == 0.0)
    marg_1 = near_int & (rounded == 1.0)
    poor_2 = near_int & (rounded == 2.0)
    other = ~(good_0 | marg_1 | poor_2)

    return OxStatusAuditSummary(
        present=True,
        total_samples=expected_length,
        valid_good_0_count=int(np.sum(good_0)),
        marginal_1_count=int(np.sum(marg_1)),
        poor_2_count=int(np.sum(poor_2)),
        other_or_nan_count=int(np.sum(other)),
        poor_or_invalid_mask=poor_2,
        marginal_or_poor_mask=(marg_1 | poor_2 | other),
    )


def oxstatus_summary_dict(summary: OxStatusAuditSummary) -> Dict[str, Any]:
    n = max(1, summary.total_samples)
    return {
        "oxstatus_present": summary.present,
        "total_samples": summary.total_samples,
        "code_0_good_count": summary.valid_good_0_count,
        "code_1_marginal_count": summary.marginal_1_count,
        "code_2_poor_count": summary.poor_2_count,
        "other_or_nan_count": summary.other_or_nan_count,
        "code_2_poor_pct": round(100.0 * summary.poor_2_count / n, 4) if summary.present else None,
        "marginal_or_poor_pct": round(
            100.0 * int(np.sum(summary.marginal_or_poor_mask)) / n, 4
        )
        if summary.present
        else None,
    }
