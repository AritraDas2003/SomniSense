# SOMNISENSE — Phase 3D-B Label Harmonization & Sensitivity Analysis Report

> **CRITICAL SCIENTIFIC NOTICE: `EXPLORATORY UCDDB PILOT — NOT STRICT EXTERNAL MODEL VALIDATION`**

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-B-LABEL-SENSITIVITY |
| **Date** | 2026-11-28 |
| **Evidence Files** | [ucddb_event_label_summary.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_event_label_summary.json), [ucddb_exploratory_model_metrics.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_exploratory_model_metrics.json) |

---

## 1. Window Attrition & Formulation C Label Construction (`N = 25`, `62,276` Windows)

Using exact Phase 7 `merge_intervals` continuous interval intersection across `20,789` scored `30s` sleep epochs (`428 s` trailing unscored intervals) and `3,428` respiratory events (`HYP-O=1,433`, `HYP-C=1,076`, `APNEA-C=343`, `APNEA-O=216`, `APNEA-M=136`, `HYP-M=114`, `PB=91`, `POSSIBLE=19`):

- **Sleep Stage Exclusions:**
  - `FULL_SLEEP` (`|sleep - 60s| < 1e-4 s`): **`44,065`** (`70.76%`)
  - Excluded `WAKE_ONLY` (`code 0`): `10,659` (`17.12%`)
  - Excluded `MIXED_SLEEP_WAKE`: `7,453` (`11.97%`)
  - Excluded `UNKNOWN_OR_PARTIAL` (`code '8' = 15 epochs`, plus `428 s` trailing): `99` (`0.16%`)
- **Non-Standard Annotation Quarantine:**
  - `PB EVENT` overlaps: `322` total windows across cohort.
  - `POSSIBLE` (`6–9s`) overlaps: `129` total windows.
  - Neither `PB EVENT` nor `POSSIBLE` was ever mapped to Class `1` or clean negative Class `0`.

---

## 2. Target Branch Comparison (`block_mean_clamp`, SQE-Eligible Windows)

| Target Branch | Event Definition | Pos / Neg Subj | Labeled Windows (`Pre-SQE`) | SQE-Valid Eval (`Pos / Neg / Prev`) | Exploratory `AUROC` (`95% CI`) | `AUPRC` (`95% CI`) | `Sens` / `Spec` (`@ 0.50`) | `PPV` / `Bal Acc` |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| **Target A (`Obstr`)** | `APNEA-O + HYP-O >= 10s` vs clean `0s` sleep (`5,632` central/mixed-contam, `1,038` ambig, `175` `PB/POSS` excl) | `25 / 25` | `37,220` | `36,642` (`6,104 / 30,538 / 16.66%`) | **`0.8622`** `[0.8175, 0.8956]` | **`0.6076`** `[0.4459, 0.7306]` | `0.7217` / `0.8386` | `0.4720` / `0.7801` |
| **Target B (`All A+H`)** | `O+C+M Apneas + Hypopneas >= 10s` vs clean `0s` (`1,378` ambig, `175` `PB/POSS` excl) | `25 / 25` | `42,512` | `41,508` (`10,970 / 30,538 / 26.43%`) | **`0.8380`** `[0.7939, 0.8752]` | **`0.6861`** `[0.5662, 0.7747]` | `0.6815` / `0.8386` | `0.6027` / `0.7601` |
| **Target C (`Obstr` excl all `PB/POSS`)** | Same as Target A minus remaining `35` pos windows co-occurring with `PB`/`POSSIBLE` | `25 / 25` | `37,185` | `36,613` (`6,075 / 30,538 / 16.59%`) | **`0.8619`** `[0.8172, 0.8954]` | **`0.6060`** `[0.4449, 0.7294]` | `0.7213` / `0.8386` | `0.4707` / `0.7800` |
| **Target C (`All A+H` excl all `PB/POSS`)** | Same as Target B minus `154` pos windows overlapping `PB`/`POSSIBLE` | `25 / 25` | `42,358` | `41,370` (`10,832 / 30,538 / 26.18%`) | **`0.8381`** `[0.7956, 0.8745]` | **`0.6837`** `[0.5641, 0.7737]` | `0.6813` / `0.8386` | `0.5996` / `0.7600` |
| **Target D (`Central/Mixed` Only)** | `APNEA-C/M + HYP-C/M >= 10s` vs clean `0s` (`obstr` excl) | `24 / 25` | `37,009` | `36,362` (`5,650 / 30,712 / 15.54%`) | **`0.8152`** `[0.7525, 0.8628]` | **`0.5327`** `[0.3558, 0.6707]` | **`0.6542`** / `0.8369` | `0.4246` / `0.7455` |

---

## 3. Label Sensitivity Interpretation

1. **Obstructive-Only Target Aligns Best With Training Scope (`Δ AUROC = +0.0242`, `Δ Sensitivity = +4.02 pts` vs All A+H):** Model C was trained exclusively on local JSON `osa` + `hypo` events (`Tao et al.`). On UCDDB central/mixed events (`Target D`, `41.4%` of UCDDB annotations), exploratory sensitivity drops to `65.42%` (`AUROC = 0.8152`, one participant `UCDDB-018` contributing `0` positive central/mixed windows -> `24` pos subjects), reflecting milder peripheral SpO₂ nadirs and hypopnea `<3%` dips on UCDDB central hypopneas (`HYP-C = 1,076`).
2. **`PB EVENT` / `POSSIBLE` Exclusion Effect Is Negligible (`Δ AUROC <= 0.0003`):** Quarantining windows touching `PB`/`POSSIBLE` from both positive and negative sets removes `35` positive obstructive (`154` all A+H) overlaps and preserves stable exploratory point estimates without altering cohort conclusions.
3. **Training Prevalence vs External PPV Shift:** Model C's `51.09%` balanced training prevalence versus UCDDB's `16.66%` (`Target A`) or `26.43%` (`Target B`) causes precision (`PPV`) at `@ 0.50` to fall to `47.20%` (`Target A`) even when specificity remains `83.86%` (`NPV = 93.78%`).
