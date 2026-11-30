# SOMNISENSE — Phase 3D-A External Data Acquisition, Licensing & Governance Plan

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-A-DATA-ACQUISITION-PLAN |
| **Date** | 2026-11-28 |
| **Workspace / Git Policy** | `SomniSense_Team/datasets/` strictly **Git-ignored** via `.gitignore`; **0 raw PSG files in Git** |

---

## 1. Access Classification & Licensing Summary

| Dataset | Access Tier | Governing License / Agreement | Credential / Approval Requirement | Current Acquisition State |
|---|---|---|---|---|
| **UCDDB v1.0.0** (`physionet.org/content/ucddb/1.0.0`) | **Publicly Downloadable Open Access** | **Open Data Commons Attribution License v1.0 (`ODC-By`)** | None beyond compliance with ODC-By attribution and PhysioNet terms | **Downloaded (Non-Holter Pilot Subset)**: `77` verified files (`768.86 MB`) in `datasets/external/ucddb/1.0.0/` |
| **MESA Sleep** (`sleepdata.org/datasets/mesa`) | **Controlled Research Access (NSRR DUA)** | National Sleep Research Resource (NSRR) Data Access and Use Agreement (`MESA`) | Individual researcher account on `sleepdata.org`, project description, institutional/faculty advisor or IRB verification where required, formal approval | **Not Downloaded (`ACCESS NOT GRANTED`)** |
| **SHHS** (`sleepdata.org/datasets/shhs`) | **Controlled Research Access (NSRR DUA)** | NSRR Data Access and Use Agreement (`SHHS`) | Individual researcher account on `sleepdata.org`, formal DUA submission & NSRR approval | **Not Downloaded (`ACCESS NOT GRANTED`)** |
| **Local Training Cohort** (`SomniSense/Sleep_Apnea_Dataset`) | **Read-Only Existing Local Data** | `Tao et al.` original license *(100% training overlap — ineligible for testing)* | Strictly read-only reference | Already local in prototype directory (`NOT` copied to `SomniSense_Team`) |

---

## 2. Recorded Acquisition Record (UCDDB Pilot Subset)

- **Source URL:** `https://physionet.org/content/ucddb/1.0.0/` (`https://physionet.org/files/ucddb/1.0.0/`)
- **Download Date:** `2026-11-28` (`~21:55 IST`)
- **Excluded Intentionally:** All `25` `*_lifecard.edf` Reynolds Holter ECG archives were excluded per Phase 3D-A minimization policy because all required signals (`SpO2`, `Pulse`, `ECG`) exist directly in the PSG `.rec` EDF files.
- **Preserved Governance Files in `datasets/external/ucddb/1.0.0/`:**
  - `SHA256SUMS.txt` (verified `77/77` files -> `0` failures)
  - `LICENSE.html` (Open Data Commons Attribution License v1.0)
  - `RECORDS`, `SubjectDetails.xls`
  - `ucddb002..028.rec` (`25` EDF files), `ucddb002..028_stage.txt` (`25` files), `ucddb002..028_respevt.txt` (`25` files)
- **Storage Hygiene:** Host C: free space verified at `147.98 GB` prior to download (`~0.52%` used by `768.86 MB` UCDDB pilot); `datasets/` added to `.gitignore`.

---

## 3. Formal Access Workflow for MESA Sleep & SHHS

No automated scraping, credential sharing, or DUA bypass is permitted. Required lawful human workflow:
1. Researcher registers an individual NSRR account at `https://sleepdata.org/` using academic/project email and complete affiliation profile.
2. Submit separate Data Access Requests for **`mesa`** (priority #1 confirmatory candidate) and **`shhs`** (priority #2 visit-stratified cohort), specifying:
   - Purpose: non-commercial retrospective academic validation & calibration research of sleep-apnea pulse-oximetry/HR detection (`SOMNISENSE`, non-diagnostic engineering prototype).
   - Non-redistribution & anti-reidentification attestation under the NSRR Data Access and Use Agreement.
   - Faculty/PI mentor approval and institutional ethics/IRB exemption or approval memo if prompted by NSRR review.
3. Upon written approval, download using official `nsrr` Ruby CLI / `nsrr` token locally into `datasets/external/mesa/` and `datasets/external/shhs/` (also covered by git-ignored `datasets/`), keeping access tokens strictly in environment variables or untracked credential stores — never inside repo files or reports.

---

## 4. Mandatory Citations & Acknowledgements

Any Phase 3D-B report or publication consuming these cohorts MUST include:

- **UCDDB:**
  - Chua, E. C.-P., Heneghan, C., McNicholas, W. T., & Goldberger, A. L. (2007). *St. Vincent's University Hospital / University College Dublin Sleep Apnea Database (version 1.0.0).* PhysioNet. `https://doi.org/10.13026/C26C7D` (ODC-By v1.0).
  - PhysioNet platform citation (current PhysioNet page cites Pollard et al., *Nature Health*, 2026 / Goldberger et al., *Circulation*, 2000).
- **NSRR (MESA & SHHS):**
  - Zhang GQ, Cui L, Mueller R, Tao S, Kim M, Rueschman M, Mariani S, Mobley D, Redline S. *The National Sleep Research Resource: towards a sleep data commons.* *J Am Med Inform Assoc.* 2018;25(10):1351–1358. `doi:10.1093/jamia/ocy064`.
- **MESA Sleep Specific:**
  - Chen X, Wang R, Zee P, et al. *Racial/Ethnic Differences in Sleep Disturbances: The Multi-Ethnic Study of Atherosclerosis (MESA).* *Sleep.* 2015;38(6):877–888; supported by NHLBI grant `R01HL098433` plus MESA parent study acknowledgements.
- **SHHS Specific:**
  - Quan SF, Howard BV, Iber C, et al. *The Sleep Heart Health Study: design, rationale, and methods.* *Sleep.* 1997;20(12):1077–85; supported by NHLBI cooperative agreements `U01HL53916`, `U01HL53931`, `U01HL53934`, `U01HL53937`, `U01HL64360`, `U01HL53938`, `U01HL53940`, `U01HL53941`, and `U01HL63463`.
