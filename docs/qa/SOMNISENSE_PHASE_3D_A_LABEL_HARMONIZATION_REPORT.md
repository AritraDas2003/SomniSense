# SOMNISENSE — Phase 3D-A Label Harmonization & Target Equivalence Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-A-LABEL-HARMONIZATION |
| **Date** | 2026-11-28 |
| **Authoritative Reference** | Read-only `SomniSense/preprocessing/phase7_sliding_window/label_pipeline.py`, `PHASE7_GATE4_DATASET_REGENERATION_REPORT.md`, and `dataset_summary.json` |

---

## 1. Authoritative Model C Training Target (`Formulation C`)

Direct inspection of `label_pipeline.py` and `phase6_final_target_semantics_audit.md` confirms the exact construction of the `96,659` Model C training labels:

1. **Temporal Window Grid:** `[W_start, W_end)` spanning **`60.0 s`** with **`10.0 s` stride**, aligned to integer `1 Hz` timestamps (`[T, T+60)`). Whole-night AHI summary labels MUST NEVER be broadcast to individual 60-second windows.
2. **Sleep Eligibility Partition (`is_full_sleep_window`):**
   - Intersect `[W_start, W_end)` continuously against scored **30-second PSG epochs**:
     - `SLEEP`: `{N1, N2, N3, R, REM, S1, S2, S3, S4}`
     - `WAKE`: `{W, WAKE}`
     - `UNKNOWN`: unannotated, artifact, or indeterminate intervals
   - Require `|window_sleep_seconds - 60.0| < 1e-4 s` (`FULL_SLEEP`). All `WAKE_ONLY`, `MIXED_SLEEP_WAKE`, and `UNKNOWN_OR_PARTIAL` windows are **excluded** (`NaN`), never coerced to negative (`0`).
3. **Continuous Union Event Overlap During Sleep (`sleep_event_overlap_seconds`):**
   - Merge all annotated respiratory event intervals intersecting `[W_start, W_end)` via `merge_intervals` (eliminating double-counting of adjacent/overlapping events) and sum the seconds falling inside `SLEEP` epochs:
     - `sleep_event_overlap_seconds >= 10.0 s` -> **Class `1` (`Positive`, `ELIGIBLE`)**
     - `sleep_event_overlap_seconds <= 1e-6 s` (`0.0 s`) -> **Class `0` (`Negative`, `ELIGIBLE`)**
     - `0.0 s < sleep_event_overlap_seconds < 10.0 s` -> **`AMBIGUOUS` (Excluded from primary binary evaluation; tracked in sensitivity checks)**
4. **Source Event Taxonomy in Training Cohort (`Tao et al.`):**
   - `dataset_summary.json` records `13,455` events across `50` patients consisting exclusively of **`hypo` (`8,916` events, duration `0.9–126.0 s`, mean `23.82 s`)** and **`osa` (`4,539` events, duration `9.0–108.6 s`, mean `26.10 s`)**. Zero explicit central (`CSA`) or mixed (`MSA`) labels appear in the local annotation JSONs (`"category_discrepancy_note": "Local JSON event_type values are reported verbatim"`).
5. **Cross-Window Dependence:** Because `10s` stride creates `83.33%` overlap between adjacent windows and `300s` rolling baselines propagate `360s` context, windows within a subject are strongly autocorrelated. All statistical uncertainty estimates must cluster by participant.

---

## 2. Cross-Dataset Annotation Mapping & Harmonization Analysis

### 2.1 Sleep-Stage Epoch Mapping

| Stage Concept | Training Cohort (`Tao et al.`) | SHHS / MESA (NSRR XML) | UCDDB (`*_stage.txt` Empirically Audited) | Target Policy |
|---|---|---|---|---|
| **REM / NREM Sleep** | `N1, N2, N3, R, REM` | XML sleep stages (`Stage 1`–`Stage 4` / `N1`–`N3` / `REM`, `30s`) | `1=REM` (`3,016`), `2=S1` (`3,403`), `3=S2` (`6,985`), `4=S3` (`673`), `5=S4` (`1,990`) | Maps cleanly -> **`SLEEP`** |
| **Wakefulness** | `W` | XML `Wake` (`0`) | `0=Wake` (`4,707` epochs) | Maps cleanly -> **`WAKE`** (`EXCLUDED`) |
| **Artifact / Unscored / Other** | Missing / unannotated (`650` windows) | Unscored / Movement / Artifact tags | PhysioNet docs list `6=Artifact`, `7=Indeterminate`; empirical audit also observed **`8` (`15` epochs across recordings)**! | Map **`6, 7, 8`** & trailing gap -> **`UNKNOWN` (`EXCLUDED`)** |

### 2.2 Respiratory-Event Taxonomy & Scoring-Criteria Mapping

| Event Category | Training Cohort (`Tao et al.`) | SHHS (`Compumedics XML`) | MESA (`Compumedics XML`) | UCDDB (`*_respevt.txt`, Empirically Audited `3,428` Rows) |
|---|---|---|---|---|
| **Obstructive Apnea** | `osa` (part of `4,539`) | `Obstructive Apnea` | `Obstructive Apnea` | `APNEA-O` (`216` rows, `6.3%`) -> **Positive candidate** |
| **Central / Mixed Apnea** | `0` local labels (`category_discrepancy_note`) | `Central Apnea` / `Mixed Apnea` | `Central Apnea` / `Mixed Apnea` | `APNEA-C` (`343`, `10.0%`), `APNEA-M` (`136`, `4.0%`) -> **Primary Positive (all A+H), excluded in Obstructive-only sensitivity** |
| **Hypopnea** | `hypo` (`8,916` rows) | **Legacy primary `>=4%` desat** vs alternate `>=3%` / arousal XML annotations | `Obstructive / Central / Mixed Hypopnea` (`>=3%` vs `>=4%` variants) | `HYP-O` (`1,433`, `41.8%`), `HYP-C` (`1,076`, `31.4%`), `HYP-M` (`114`, `3.3%`); includes `<3%` drops (`e.g. 2.1%` observed in `ucddb002`) |
| **Non-Standard / Borderline Events** | None | SpO2 artifacts (must NOT be treated as apnea!) | SpO2/equipment artifacts (must exclude) | **`PB EVENT`** (`91` rows, `2.7%` periodic breathing) & **`POSSIBLE`** (`19` rows, `0.55%`, durations `6–9s`) |

---

## 3. Target Equivalence Verdict & Mandatory Sensitivity Stratifications

### Strict Target Equivalence Classification

> **`LABEL CONTRACT NOT VERIFIED` FOR EXACT 1:1 EQUIVALENCE** (across SHHS, MESA, and UCDDB)

**Why strict 1:1 equivalence cannot be declared unchecked:**
1. **Desaturation-Rule Heterogeneity:** Hypopnea scoring threshold shifts between cohorts (`>=4%` legacy SHHS vs `>=3%` AASM vs `ucddb002` `2.1%` hypopneas vs Embla/`Tao et al.`), directly shifting event prevalence and oximetry response strength.
2. **Central & Periodic Breathing Burden (`41.4%` + `2.7%` in UCDDB):** Training JSONs (`Tao et al.`) recorded zero explicit central or periodic-breathing labels, whereas `ucddb` contains `1,419` central events (`APNEA-C` + `HYP-C`) and `91` `PB EVENT` intervals.
3. **Borderline Annotations (`POSSIBLE` in UCDDB):** Events shorter than 10s (`6–9s`) occur in UCDDB; forcing them into Class `1` or Class `0` corrupts boundary evaluation.

### Mandatory Harmonization Protocol for Phase 3D-B

To prevent distorted accuracy claims while enabling scientifically honest external benchmarking:
1. **Primary Formulation C Harmonized Target (AASM-Aligned Apnea + Hypopnea Burden):**
   - Treat `Obstructive + Central + Mixed Apneas and Hypopneas` inside `FULL_SLEEP` epochs with `sleep_event_overlap >= 10.0 s` as **`1`**, `0.0 s` as **`0`**, and `(0, 10.0 s)` as **`AMBIGUOUS` (excluded from primary binary metric, reported separately)**.
   - For UCDDB specifically: exclude or quarantine any window intersecting `PB EVENT` or `POSSIBLE` from the clean negative class (`0`), reporting sensitivity with vs without `PB EVENT` / `POSSIBLE`.
2. **Mandatory Stratified Label Sensitivities:**
   - **Sensitivity S1 (`Obstructive-Only Target`):** Evaluate `(APNEA-O + HYP-O)` vs clean normal sleep, isolating sensitivity to `41.4%` central events in UCDDB.
   - **Sensitivity S2 (`Hypopnea >=3% / >=4% Stratified`, SHHS/MESA):** Verify performance stability across `3%`-desaturation vs `4%`-desaturation scoring definitions using NSRR XML/harmonized metadata.
   - **Sensitivity S3 (`Formulation A & B`):** Verify concordance between aggregate sleep overlap (Formulation C), unrestricted window overlap (Formulation A), and single-event overlap `>=10s` (Formulation B).
   - **Sensitivity S4 (`Unfiltered Continuous Monitoring Simulation`):** Report what happens during `WAKE_ONLY` and `MIXED_SLEEP_WAKE` windows separately, because live wearable operation (`Phase 3E` / future device) lacks EEG sleep staging!
