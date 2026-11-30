# SOMNISENSE — Phase 3D-C: MESA Label Harmonization Report

**Phase:** 3D-C  
**Windowing Standard:** Phase 7 Formulation C (`60s` window / `10s` stride, causal `t_avail = w_end`)  
**Implementation:** [mesa_xml_parser.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_xml_parser.py), [mesa_label_harmonizer.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_label_harmonizer.py), [mesa_window_builder.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_window_builder.py)  

---

## 1. Dual XML Annotation Ingestion & Format Equivalence

MESA distributes annotations in two parallel XML directories (`annotations-events-profusion/` with root `<CMPStudyConfig>` and `annotations-events-nsrr/` with root `<PSGAnnotation>`). Both parsers normalize annotations into unified `SleepEpoch` (`30s` intervals) and `MesaScoredEvent` records, and `compare_profusion_and_nsrr_xml` verifies epoch-by-epoch and interval-by-interval alignment before confirmatory evaluation:

| Sleep Stage | Compumedics Profusion (`<SleepStage>`) | NSRR XML (`<EventConcept>`) | SOMNISENSE Partition |
| :--- | :--- | :--- | :--- |
| Wake | `0` | `Wake\|0` | `WAKE` (`is_full_sleep = False`) |
| N1 | `1` | `Stage 1 sleep\|1` | `SLEEP` |
| N2 | `2` | `Stage 2 sleep\|2` | `SLEEP` |
| N3 / SWS | `3`, `4` | `Stage 3 sleep\|3`, `Stage 4 sleep\|4` | `SLEEP` (`is_nrem_s34 = True` for Phase 3B calm-NREM audit) |
| REM | `5` | `REM sleep\|5` | `SLEEP` |
| Movement / Unscored | `6`, `9`, `-1` | `Movement\|6`, `Unscored\|9` | `UNKNOWN` (`is_full_sleep = False`) |

---

## 2. The Critical MESA `Unsure` Hypopnea Convention

According to documented NSRR / Compumedics Profusion MESA conventions:
- **`Hypopnea`** encodes respiratory events with **30%–50%** airflow reduction.
- **`Unsure`** encodes respiratory events with **> 50%** airflow reduction (arising from Compumedics Profusion / historical Reading Center scoring taxonomy export rules — **NOT** human scorer uncertainty).

**Required Confirmatory Rule:** Primary obstructive labeling MUST combine `Obstructive apnea` + `Hypopnea` (30–50%) + `Unsure` (>50%). Dropping `"Unsure"` would silently eliminate severe hypopneas (`> 50%` flow drop) and systematically convert true positive respiratory events into false negatives!

---

## 3. Continuous `[start_sec, end_sec)` Formulation C Window Logic

Reusing exact shared interval logic from [ucddb_window_builder.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/ucddb_window_builder.py):
1. All scored intervals intersecting `[w_start, w_end)` for an active target tag set are clipped and union-merged via `merge_intervals` (eliminating double-counting if events overlap).
2. Merged intervals are intersected strictly against `SLEEP` epochs (`sleep_ov`).
3. Window eligibility requires `is_full_sleep == True` (`60.0s` continuous `SLEEP`; Wake, Mixed Sleep/Wake, and Unscored windows are `EXCLUDED`).
4. Binary Formulation C label rules:
   - `sleep_ov >= 10.0s` -> **`1` (`ELIGIBLE_POS`)**
   - `sleep_ov == 0.0s` -> **`0` (`ELIGIBLE_NEG`)**
   - `0.0s < sleep_ov < 10.0s` -> **`None` (`AMBIGUOUS` boundary excluded from binary denominator, tracked separately)**

---

## 4. Seven Pre-Registered Confirmatory & Sensitivity Label Branches

Implemented identically across all recordings in [mesa_window_builder.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_window_builder.py):

| Branch Column | Included Respiratory Event Categories | Exclusion / Disaggregation Condition | Scientific Purpose |
| :--- | :--- | :--- | :--- |
| `target_primary_obstr` **(Primary)** | `Obstructive apnea` + `Hypopnea (30–50%)` + `Unsure (>50%)` | Excludes `(0, 10s)` ambiguous, non-`FULL_SLEEP`, and pre-registered `1738`/`6476` | Authoritative MESA confirmatory endpoint matching `Tao et al.` obstructive definition |
| `target_all_ah` | Above + `Central apnea` + `Mixed apnea` | Same `FULL_SLEEP` + `>= 10s / 0s` rule | Quantifies sensitivity to central & mixed events |
| `target_no_unsure_sensitivity` | `Obstructive apnea` + `Hypopnea (30–50%)` **without `Unsure`** | Explicit ablation of `Unsure` events | Quantifies bias size if MESA `Unsure` convention were ignored |
| `target_hypopnea_3pct` | `Obstructive apnea` + (`Hypopnea`/`Unsure` with `>= 3%` linked desaturation or unmarked) | Uses companion `SpO2 desaturation` / `<Desaturation>` metadata | Tests AASM `3%` hypopnea linkage sensitivity |
| `target_hypopnea_4pct` | `Obstructive apnea` + (`Hypopnea`/`Unsure` with `>= 4%` linked desaturation) | Stricter `4%` CMS-style desaturation linkage | Aligns MESA XML hypopneas toward MESA `oahi4` summary definition |
| `target_central_mixed` | `Central apnea` + `Mixed apnea` only | Isolates non-obstructive events in the negative pool | Audits whether central apneas drive false positives |
| `target_exclude_pb_artifact` | Same as `target_primary_obstr` | Excludes windows overlapping `Periodic breathing` or `SpO2 artifact` | Isolates human-flagged oximetry artifacts & Cheyne-Stokes patterns |

*(An eighth operational sensitivity track runs Model C over `oxstatus_poor2_masked` streams so `OxStatus == 2` masking impact is reported independently of annotation sensitivity.)*
