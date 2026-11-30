# SOMNISENSE — Phase 3D-A External PSG Dataset Feasibility Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-A-DATASET-FEASIBILITY |
| **Date** | 2026-11-28 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Git Branch / Base Commit** | `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Target Evaluated Model** | Frozen `phase7_model_c:1.0.0` (16 features, threshold `0.50`, unchanged) |
| **Phase 3D-A Verdict** | **`PHASE 3D-A PASS WITH LIMITATIONS`** |

---

## 1. Executive Summary & Dataset Comparison

An independent feasibility, channel, licensing, temporal-alignment, and label-compatibility assessment was executed across three candidate external polysomnography (PSG) datasets (**SHHS**, **MESA Sleep**, and **UCDDB**), grounded against the true provenance of frozen Model C v1.0.0 (`Tao et al.` 50-patient Embla RemLogic 1 Hz `OSat` + `Heart Rate` exports in read-only `C:\Users\LORD\Downloads\Minor_Project\SomniSense\Sleep_Apnea_Dataset`).

| Dimension | SHHS (`sleepdata.org/datasets/shhs`) | MESA Sleep (`sleepdata.org/datasets/mesa`) | UCDDB v1.0.0 (`physionet.org/content/ucddb/1.0.0`) |
|---|---|---|---|
| **Cohort Size** | **~5,804** recordings (Visit 1: 1995–1998) & **~2,651** (Visit 2: 2001–2003); repeated subjects across visits | **2,056** overnight PSG EDF recordings (from 2,237 MESA Sleep participants) | **25** adult recordings (`21M, 4F`, age `50 ± 10`, AHI `24.1 ± 20.3`, `1.7–90.9`) |
| **Access / Licensing** | NSRR account + approved Data Use Agreement (DUA) + IRB/supervisor/research-purpose review; citations + NHLBI grant acknowledgements required | NSRR account + approved DUA + research-purpose review; citations + NHLBI `R01HL098433` acknowledgement required | **Public open access** (`ODC-By v1.0`); citations + attribution required |
| **Acquisition Status** | **Not downloaded** (access not requested/granted in this task) | **Not downloaded** (access not requested/granted in this task) | **Downloaded (non-Holter pilot subset: 77 files, 768.86 MB, 0 SHA-256 failures)** |
| **Oximetry Signal** | `SaO2` / `SpO2` (`1 Hz`, Nonin finger oximeter) | `SpO2` (`1 Hz`, Nonin) + `OxStatus` (`1 Hz`) + raw `Pleth` (`256 Hz`) | `SpO2` (`8 Hz` continuous EDF float, `-0.379%` to `100.056%`) — *observed in all 25 `.rec` files* |
| **Cardiac / HR Signal** | **Visit-dependent:** `H.R.`/`HR` (`1 Hz` SHHS-1, ECG-derived) vs `PR` (`1 Hz` SHHS-2, oximeter); raw `ECG` (`125 Hz` / `250–256 Hz`) | `HR` (`1 Hz` oximeter-derived), optional `DHR`, raw `EKG` (`256 Hz`) | `Pulse` (`8 Hz` oximeter PR, `-1.03` to `247.93 BPM`, `0.0–8.12%` OOB) + raw `ECG` (`128 Hz`) — *observed in 25/25 `.rec` files* |
| **Event & Stage Annotations** | Separate Compumedics / NSRR XML (`30s` sleep stages + apneas/hypopneas; primary `>=4%` vs `3%`/arousal variants) | Separate Compumedics / NSRR XML (`30s` stages + apneas/hypopneas; `3%`/`4%`/arousal variants) | `*_stage.txt` (`30s` R&K codes `0..5, 8`) + `*_respevt.txt` (`3,428` rows: `O/C/M` apnea & hypopnea, `PB EVENT`, `POSSIBLE`) |
| **Strict Model C v1.0.0 Feature Parity** | Heterogeneous / unverified cross-vendor `H.R.`/`PR` vs Embla (`PENDING NSRR ACCESS`) | Best future multi-center 1 Hz `SpO2`+`HR` candidate; vendor HR derivation difference remains (`PENDING NSRR ACCESS`) | **`NOT COMPATIBLE FOR STRICT MODEL C v1.0.0 VALIDATION`** (`8 Hz -> 1 Hz` resampling & smoothing shift; **Exploratory Technical Pilot Only**) |
| **Role in Phase 3D** | Confirmatory External Cohort #2 (Visit-disjoint once DUA approved; SHHS-1 prior to repeated-visit handling) | **Primary Confirmatory External Cohort #1** (once NSRR DUA approved) | **Immediate Exploratory Technical Pilot** (`N=25` software/SQE/pipeline end-to-end rehearsal) |

---

## 2. Detailed Assessment by Candidate Dataset

### 2.1 SHHS — Sleep Heart Health Study

- **Documentation Verified:** `https://sleepdata.org/datasets/shhs/` (Compumedics PSG acquisition across SHHS-1 baseline and SHHS-2 follow-up).
- **Signal Reality & Montage Pitfalls:**
  - Do not assume uniform EDF channel headers across SHHS EDFs: channel labels vary between visits and hardware revisions (`SaO2`/`SpO2`/`OX_STAT` at `1 Hz`; `H.R.`/`HR` at `1 Hz` in SHHS-1 vs `PR` at `1 Hz` in SHHS-2; raw `ECG` at `125 Hz` in SHHS-1 and `250 Hz`/`256 Hz` in SHHS-2).
  - EDF files frequently exhibit end-of-recording zero padding or dropout blocks requiring strict masking rather than treating `0` as valid telemetry (`signal_processing.py` rejects `<50% SpO2` / `<30 BPM HR`).
- **Repeated-Participant Risk:** SHHS-2 re-examined a large subset of SHHS-1 participants (`~2,651` follow-up scans). Visit 1 and Visit 2 MUST NEVER span separate evaluation/calibration folds unless participant IDs (`nsrrid`) are strictly grouped.
- **Labeling Caveat:** Legacy SHHS primary endpoints emphasized `>=4%` oxygen desaturation for hypopneas, whereas NSRR also exposes `>=3%`/arousal-linked variables (`nsrr_ahi_hp3r_aasm15`) and event-level XMLs. Using `>=4%` XML events alone without checking hypopnea definition diverges from AASM 3% / Embla clinical scoring used in modern cohorts.
- **Access Status:** Restricted under NSRR DUA (`NOT VERIFIED` locally; no data downloaded).

### 2.2 MESA Sleep (`https://sleepdata.org/datasets/mesa/`)

- **Documentation Verified:** `2,056` overnight Compumedics Somte in-home PSG EDF recordings paired with Profusion/NSRR XML event annotations, plus multi-ethnic demographics (`Black, Chinese, Hispanic, White`) and sleep covariates.
- **Signal Readiness:** Provides native **`1 Hz SpO2`**, **`1 Hz HR`**, and **`1 Hz OxStatus`** alongside `256 Hz EKG` and `256 Hz Pleth` (Nonin 8000). Having native `1 Hz SpO2` + `1 Hz HR` avoids arbitrary `ECG -> R-R -> 1 Hz` algorithm divergence when testing Model C's 16-feature contract, making **MESA Sleep the strongest confirmatory external validation target** pending NSRR DUA approval.
- **Remaining Caveats:**
  1. `OxStatus` vs SomniSense Phase 3B SQE interactions must be logged separately (and never fed into Model C weights).
  2. MESA's `HR` originates from Nonin finger oximetry rather than Embla RemLogic ECG/oximetry export (`Tao et al.`), so cross-device smoothing shifts (especially affecting `hr_sampled_rmssd`, `hr_mean_absolute_diff`, and `spo2_std`) must be quantified explicitly via feature-distribution comparison (PSI/KS) in Phase 3D-B.
  3. MESA captures older adults (multi-ethnic US cohort) and unattended home PSG noise profiles, distinct from hospital-attended Beijing cohort (`Tao et al.`).
- **Access Status:** Restricted under NSRR DUA (`NOT VERIFIED` locally; no data downloaded).

### 2.3 UCDDB v1.0.0 (`https://physionet.org/content/ucddb/1.0.0/`)

- **Empirical Inspection Completed (`25/25` subjects):** Non-Holter archive subset (`77` files, `768.86 MB`, `0` SHA-256 mismatches against official `SHA256SUMS.txt`, stored cleanly in git-ignored `datasets/external/ucddb/1.0.0/`). See [UCDDB Pilot Readiness Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_A_UCDDB_PILOT_READINESS_REPORT.md) and [ucddb_inventory_manifest.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_inventory_manifest.json).
- **Exact Channel Discovery (`25/25` `.rec` EDF files):** Every `.rec` recording contains `SpO2` (`'%'`, `8.0 Hz`), `Pulse` (`'1/min'`, `8.0 Hz`), and `ECG` (`'NV'`, `128.0 Hz`), removing any need to download the separate `_lifecard.edf` Holter ECG archives. Three minor header variants exist across subjects (14 files standard 14 channels, 10 files with `Sound` spelled `'Soud'`, 1 file with `Right leg`/`Left leg` EMG making 16 channels).
- **Why Strict Model C v1.0.0 Compatibility Fails (`NOT COMPATIBLE FOR STRICT MODEL C v1.0.0 VALIDATION`):**
  1. **Sampling Rate Mismatch (`8 Hz` vs `1 Hz`):** Both `SpO2` and `Pulse` are recorded at `8 Hz` continuous EDF physical floats (not `1 Hz`), requiring explicit deterministic decimation / anti-aliased windowing before entering SomniSense's `1 Hz` causal grid.
  2. **Oximeter Pulse Rate Smoothing Shift:** Empirical signal probing ([ucddb_signal_probe_summary.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/ucddb_signal_probe_summary.json)) shows UCDDB `Pulse` decimated to `1 Hz` has median consecutive `|ΔHR| = 0.452 BPM` (range `0.269–0.744 BPM`) vs `0.7288 BPM` median in Model C training (`feature_schema.json`). Replacing `Pulse` with Pan-Tompkins HR from `128 Hz ECG` also violates feature-pipeline freeze (different HR extractor than `Tao et al.`).
  3. **EDF Scaling Overshoot & Artifacts:** Empirically measured `243` `8 Hz` SpO2 samples exceeding `100.0%` (up to `100.056%`) due to EDF 16-bit digital-to-physical scaling rounding, plus probe-off values down to `-0.379%` SpO2 and `-1.03` to `247.93 BPM` Pulse (`0.0%–8.12%` out of `[30, 220]`).
  4. **Severe Cohort Size & Selection Bias:** Only `25` adult clinic-referred patients (`21` male / `84%` male, `4` female; AHI range `1.7–90.9`), explicitly excluding cardiac disease, autonomic dysfunction, and HR-altering drugs. Unusable as proof of broad population generalization or statistical calibration.

---

## 3. Existing Local Inventory Summary

- **Active Workspace (`SomniSense_Team`):** Contains `0` clinical datasets tracked in Git; `.gitignore` updated with `datasets/` so external UCDDB files under `datasets/external/ucddb/1.0.0/` remain excluded from Git.
- **Read-Only Prototype (`C:\Users\LORD\Downloads\Minor_Project\SomniSense\Sleep_Apnea_Dataset`):** `50` adult PSG patients (`01`..`50`). **`100%` (`50/50` patients, `96,659/96,659` benchmark windows) were used to fit frozen `model_c_pipeline.joblib`**, making it **strictly ineligible** for independent validation.
- **Python Environment (`SomniSense\.venv`):** `Python 3.14.10`, `numpy 2.5.3`, `pandas 3.0.5`, `scipy 1.18.1`, `scikit-learn 1.9.1`, `joblib 1.6.0`. Note: `pyedflib` and `mne` are not installed; EDF binary parsing is cleanly handled via standard library `struct` + `numpy` with zero third-party binary wheel bloat needed for header/signal extraction.
