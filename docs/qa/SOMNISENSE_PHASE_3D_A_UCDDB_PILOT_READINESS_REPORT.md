# SOMNISENSE — Phase 3D-A UCDDB Exploratory Pilot Readiness Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-A-UCDDB-PILOT-READINESS |
| **Date** | 2026-11-28 |
| **Dataset Version / Source** | `UCDDB v1.0.0` (`https://physionet.org/content/ucddb/1.0.0/`) |
| **Local Directory** | `datasets/external/ucddb/1.0.0/` (git-ignored via `.gitignore`) |
| **Machine-Readable Evidence** | [ucddb_inventory_manifest.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_inventory_manifest.json), [ucddb_signal_probe_summary.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_signal_probe_summary.json) |
| **Role Classification** | **READY FOR EXPLORATORY TECHNICAL PILOT (`N=25`) — `NOT COMPATIBLE FOR STRICT MODEL C v1.0.0 VALIDATION`** |

---

## 1. Acquisition & Cryptographic Verification

- **Files Verified:** `77 / 77` non-Holter archive files (`25` `.rec` EDF PSGs, `25` `_respevt.txt`, `25` `_stage.txt`, `RECORDS`, `SubjectDetails.xls`) totaling **`768.86 MB`**, plus `SHA256SUMS.txt` and `LICENSE.html` (`79` files total, `768.90 MB` on disk).
- **Integrity Audit:** `0 / 77` SHA-256 checksum failures against PhysioNet `SHA256SUMS.txt`.
- **Holter Exclusion:** All `25` `*_lifecard.edf` files were excluded as redundant (`ECG` at `128 Hz`, `SpO2` at `8 Hz`, and `Pulse` at `8 Hz` are inside every `.rec` PSG file).
- **License Preserved:** Open Data Commons Attribution License v1.0 (`ODC-By`).

---

## 2. Empirical EDF Header & Signal Audit (`25 / 25` Recordings)

Binary parsing across all `25` `.rec` EDF files established:

| Channel / Property | Observed Empirical Result Across `25 / 25` Files | Operational Impact for Phase 3D-B Pilot |
|---|---|---|
| **Channel Layouts** | `14` files standard 14 ch (`Sound`), `10` files `Sound` misspelled `'Soud'`, `1` file adds `Right leg`/`Left leg` (16 ch) | Parser must select channels by exact label (`'SpO2'`, `'Pulse'`, `'ECG'`), never fixed channel index! |
| **`SpO2`** | Present in **`25 / 25`**, unit `'%'`, **`8.0 Hz`** (`8` samples/1s EDF record), continuous float scaling | Min observed `-0.379%`, max **`100.056%`** (`243` 8 Hz samples `> 100.0%` from int16 scaling). Requires deterministic `8->1 Hz` downsampling + `[100.0, 100.1)` epsilon clamp study. |
| **`Pulse`** | Present in **`25 / 25`**, unit `'1/min'`, **`8.0 Hz`**, range `-1.03` to `247.93 BPM`, `0.0%–8.12%` OOB (`<30` or `>220`) | Decimated to `1 Hz`: consecutive sample `|ΔHR|` median = **`0.452 BPM`** (`0.269–0.744`) vs training median `0.7288 BPM` (**smoothed pulse rate shift**). |
| **`ECG`** | Present in **`25 / 25`**, unit `'NV'`, **`128.0 Hz`** | Usable only for an exploratory QRS R-R comparison sensitivity branch, NOT strict v1.0.0 scoring. |

---

## 3. Annotation & Temporal Alignment Audit

### 3.1 Sleep Stages (`*_stage.txt`)

Total epochs parsed across all `25` files: `20,789` (`30s` each):
- `0` (`Wake`): `4,707`
- `1` (`REM`): `3,016`
- `2` (`Stage 1`): `3,403`
- `3` (`Stage 2`): `6,985`
- `4` (`Stage 3`): `673`
- `5` (`Stage 4`): `1,990`
- **`8` (`Unlisted/Artifact/Movement`):** `15` epochs *(not listed in standard PhysioNet `0–7` text summary -> map strictly to `UNKNOWN` and exclude under Formulation C!)*
- Recording-to-stage span delta (`EDF_total_s - n_stage * 30s`): `1.0 s` to `30.0 s` (trailing incomplete epoch cleanly absorbed into `UNKNOWN`).

### 3.2 Respiratory Events (`*_respevt.txt`)

Total event lines parsed across all `25` files: **`3,428` rows**:
- `HYP-O`: `1,433` (`41.8%`)
- `HYP-C`: `1,076` (`31.4%`)
- `APNEA-C`: `343` (`10.0%`)
- `APNEA-O`: `216` (`6.3%`)
- `APNEA-M`: `136` (`4.0%`)
- `HYP-M`: `114` (`3.3%`)
- `PB EVENT` (`PB`): `91` (`2.7%`)
- `POSSIBLE`: `19` (`0.55%`, short `6–9s` borderline durations)

### 3.3 Direct Timestamp Alignment Verification

Unwrapping `*_respevt.txt` clock `HH:MM:SS` against EDF header `starttime` (`HH.MM.SS`, adding `+86400s` when `rel_sec < -1800s`):
- **`3,428 / 3,428` (`100%`)** of events fell strictly inside `[0, EDF_total_seconds]` (`CLOCK_OOB: []`).
- Spot-check against `.rec` `SpO2` signals confirmed tight nadir concordance (e.g., `ucddb002` `01:42:22` `APNEA-O` reported `Low=87.9%` vs observed `.rec` minimum `88.09%`; `ucddb003` `00:48:34` post-midnight `APNEA-O` reported `Low=89.8%` vs observed `89.8%`). **Temporal alignment is empirically VERIFIED for UCDDB.**

---

## 4. Cohort Limitations & Next-Step Execution Gate

1. **Why UCDDB Is Exploratory Only:** `N = 25` clinic-referred adult subjects (`21M, 4F`), zero cardiac/autonomic/medicated patients, zero healthy community controls, AHI `1.7–90.9`, `8 Hz -> 1 Hz` smoothed `Pulse` shift, `41.4%` central respiratory events, and sub-3% hypopneas.
2. **Next Executable Step (Phase 3D-B Exploratory Pilot):** UCDDB is 100% technically ready locally to execute an **exploratory pilot evaluation harness** (measuring feature shifts PSI/KS, Phase 3B calm-sleep FRR and event-window rejection rates, raw discrimination/calibration descriptives, and `PB`/`POSSIBLE`/`Central` sensitivity) **while submitting formal NSRR DUA applications for MESA Sleep and SHHS** for later confirmatory validation.
