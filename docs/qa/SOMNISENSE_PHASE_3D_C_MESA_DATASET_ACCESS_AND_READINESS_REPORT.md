# SOMNISENSE — Phase 3D-C: MESA Dataset Access & Readiness Report

**Phase:** 3D-C (Confirmatory External Evaluation Preparation & Data-Access Governance)  
**Dataset:** Multi-Ethnic Study of Atherosclerosis (MESA) Sleep (`sleepdata.org/datasets/mesa`, NSRR)  
**NSRR Access Status:** **NOT YET GRANTED** (`MESA_ACCESS_NOT_GRANTED`) — human DUA submission, institutional review, and NSRR approval are required before any MESA EDF or XML file can be downloaded or processed.  
**Authorization Posture:** Offline technical preparation & human-governance preparation only. **Zero** restricted MESA files exist locally (`datasets/external/mesa` is absent).  

---

## 1. Executive Access & Governance Verdict

- **Pipeline Engineering Readiness:** **READY FOR POST-APPROVAL EXECUTION** (`6/6` deterministic unit tests passed; `--dry-run` readiness checks passed; `5/5` frozen Model C SHA-256 hashes verified).
- **Dataset Access & Confirmatory Evidence Status:** **PENDING HUMAN NSRR DUA APPROVAL**. No MESA PSG signals or NSRR XML annotations have been downloaded or evaluated. Synthetic unit-test fixtures exercised during `--dry-run` validate pipeline mechanics only and MUST NOT be reported or interpreted as MESA external validation performance.

---

## 2. Official MESA Sleep Dataset Characteristics (Public NSRR Documentation)

Based strictly on public NSRR MESA documentation (`https://sleepdata.org/datasets/mesa/files/documentation`):

| Dimension | Verified MESA Specification | Significance for SOMNISENSE Model C v1.0.0 |
| :--- | :--- | :--- |
| Cohort Size | Unattended in-home PSGs (`N = 2,056` PSGs across MESA Exam 5 Sleep Ancillary cohort; subset within `> 2,200` total sleep study participants including actigraphy/questionnaires) | Over 80x subject-level statistical power relative to UCDDB (`N = 25`), resolving wide patient-cluster CI uncertainty |
| Acquisition Hardware | **Compumedics Somte** unattended home PSG + **Nonin 8000** finger pulse oximeter | Different oximeter manufacturer vs Phase 7 training (**Embla RemLogic** `1 Hz OSat` / `Heart Rate`); device-transfer shift must be quantified rather than assumed absent |
| Target Physiological Channels | `SpO2` (`1 Hz`, `%`), `HR` (`1 Hz` oximetry-derived, `bpm`), `OxStatus` (`1 Hz` proprietary oximetry status) | Matches Model C native **`1 Hz`** temporal cadence without `8 Hz` UCDDB downsampling loss |
| Auxiliary Cardiac / Optical Channels | `Pleth` (`256 Hz`), `EKG` (`256 Hz`), `DHR` (derived/beat-to-beat where present) | Explicitly **NOT** primary Model C inputs (`NOT_COMPATIBLE` for strict v1.0.0 contract); tracked in inventory & exploratory sensitivity only |
| Annotation Formats | `annotations-events-profusion/` (`<CMPStudyConfig>`) & `annotations-events-nsrr/` (`<PSGAnnotation>`) | Dual XML parsers implemented cleanly with automated cross-format equivalence check |
| Critical Hypopnea Tag | `Hypopnea` = `30%–50%` airflow reduction; **`Unsure`** = `> 50%` airflow reduction | Both tags MUST be included to prevent severe-hypopnea omission bias |
| Public Manuals Indexed | `MESA_Sleep_Data_Documentation_Guide.pdf` (`298 KB`), `MESA_Sleep_Polysomnography_Manual_of_Procedures.pdf` (`1.9 MB`), `MESA_Sleep_Polysomnography_Scoring_Manual.pdf` (`732 KB`), Actigraphy Manuals | Publicly fetchable after DUA / via `nsrr download mesa/documentation` |

---

## 3. Infrastructure, Environment & Baseline Integrity Verification

| Check Item | Verified Status | Observed Value / Evidence |
| :--- | :--- | :--- |
| Active Git Branch | Verified | `stage4/continuous-monitoring-simulator` |
| Baseline Commit (`HEAD`) | Verified | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| Host Disk (`C:`) Free Space | Sufficient for MESA EDF+XML staging (~40–80 GB depending on file selection) | `149,169,422,336` bytes (`~138.9 GiB` / `149.17 GB`) |
| Python Interpreter | Verified | [python.exe](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense/.venv/Scripts/python.exe) (`Python 3.14.10`) |
| Model C Artifacts (`v1.0.0`) | `5/5` SHA-256 hashes verified unchanged | [model_c_hash_manifest.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/mesa/model_c_hash_manifest.json) |
| Phase 3B Sensor Quality Engine | Unmodified | `phase3b_sqe:1.0.0` ([sensor_quality.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py)) |
| Read-Only Training Benchmark | Readable for PSI/KS reference | `96,659` windows across `50` patients (`SomniSense/preprocessing/phase7_sliding_window/output/...`) |
| Local `datasets/` Ignore Protection | Protected against accidental commit | `datasets/` present in `.gitignore`; `datasets/external/mesa` does not exist |

---

## 4. Relationship to Phase 3D-B UCDDB Exploratory Pilot

Phase 3D-B established via 25 UCDDB recordings that frozen Model C v1.0.0 retained discrimination (`AUROC 0.8622` for obstructive A+H; `0.8380` for all A+H) while encountering substantial feature shift (`spo2_time_below_95` `PSI = 1.5427`, `hr_sampled_rmssd` `PSI = 2.6545`, `hr_mean_absolute_diff` `PSI = 2.1595`) and `7.95%` event-window SQE rejections driven largely by rapid apnea resaturations (`1.8–9.97%/s`) triggering `EXCESSIVE_SIGNAL_NOISE` / `POSSIBLE_MOTION_ARTIFACT` / `SENSOR_DRIFT_SUSPECTED`.

MESA provides native `1 Hz` Nonin pulse oximetry (`SpO2` and `HR`) across a multi-center community cohort, allowing confirmatory evaluation to separate **sampling-rate artifacts** (e.g., `8 Hz` block-mean vs UCDDB BBI quantization) from **true clinical population, scoring, and Nonin-vs-Embla device shift** once NSRR DUA access is granted.
