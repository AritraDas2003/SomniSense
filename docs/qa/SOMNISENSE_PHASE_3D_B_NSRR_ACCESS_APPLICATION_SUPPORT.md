# SOMNISENSE — NSRR Access Application Support Packet (MESA Sleep & SHHS)

> **GOVERNANCE NOTICE:** This document provides structured technical text to assist an authorized human researcher and academic supervisor in registering at `https://sleepdata.org/` and submitting Data Use Agreement (DUA) requests for **MESA Sleep** and **SHHS**. Institutional affiliation details, faculty/PI mentor details, and IRB/ethics determinations marked `[TO BE SUPPLIED BY RESEARCHER]` must be completed by the human applicant; nothing in this file may be fabricated or used to bypass NSRR review.

---

## 1. Administrative Placeholders (Complete Manually)

| Field | Applicant Entry |
|---|---|
| **Applicant Name & Email** | `[TO BE SUPPLIED BY RESEARCHER]` |
| **Institution / University / Department** | `[TO BE SUPPLIED BY RESEARCHER]` |
| **Faculty / Principal Investigator (PI) Sponsor** | `[TO BE SUPPLIED BY RESEARCHER]` |
| **IRB / Ethics Review Status** | `[TO BE SUPPLIED BY RESEARCHER — e.g., Secondary analysis of de-identified existing NSRR datasets]` |
| **Target Datasets Requested** | **Primary:** `mesa` (MESA Sleep); **Secondary:** `shhs` (SHHS-1 / SHHS-2) |

---

## 2. Draft Research Project Title & Abstract

- **Project Title:** *External Benchmarking and Calibration Stability of a Causal Two-Channel Pulse Oximetry and Heart-Rate Sleep-Apnea Window Screening Prototype (`SOMNISENSE`) Using Independent Polysomnography Cohorts*
- **Non-Commercial Academic Purpose:** Strictly non-commercial university engineering and biomedical informatics validation project aimed at evaluating generalization, feature-distribution shift, false-rejection sensitivity, and probability calibration of a frozen 16-feature logistic-regression baseline (`phase7_model_c:1.0.0`). Zero clinical diagnosis, patient care deployment, or commercial productization is claimed or pursued.

---

## 3. Dataset Justification & Technical Scope

1. **Why MESA Sleep (`N = 2,056`) Is Primary:** Prior retrospective development used `50` single-center hospital patients (`Tao et al.`), and an open-access `25`-subject pilot (`UCDDB v1.0.0`) proved underpowered and incompatible on strict `1 Hz` sampling & calibration (`ECE = 14.9%–22.3%`, `N=25` male-skewed referral sample). MESA provides `2,056` multi-ethnic unattended in-home PSGs containing **native `1 Hz SpO2`**, **`1 Hz HR`**, **`1 Hz OxStatus`**, and scored Compumedics XML annotations supporting strict `3%` vs `4%` hypopnea stratification without arbitrary raw-ECG HR substitution.
2. **Why SHHS (`N = 5,804` / `2,651`) Is Secondary:** Evaluates cross-visit drift (SHHS-1 `H.R.` vs SHHS-2 `PR`), multi-center protocol heterogeneity, and strict participant-grouped repeated-visit independence.

---

## 4. Proposed External Validation & Data-Protection Protocol

- **Locked Evaluation Protocol:** Frozen `phase7_model_c:1.0.0` (immutable 16 predictors, threshold `0.50`) will be evaluated patient-disjoint (`AUROC`, `AUPRC`, `Sens`/`Spec`/`PPV`/`NPV`, `Brier`, `Log Loss`, `10-bin ECE`, calibration slope/intercept) with `2,000`-replicate participant-cluster bootstrap CIs, plus separate `Phase 3B` calm-NREM false-rejection and true-event rejection audits. No calibration model will be evaluated on the same participant cluster on which it is fitted.
- **Data Security & Non-Redistribution Commitments:**
  - Raw EDF/XML/CSV recordings stored strictly inside local, access-restricted `datasets/` storage excluded from version control (`.gitignore`) and never pushed to GitHub or external servers.
  - Zero redistribution to third parties and zero attempts at participant re-identification under the NSRR Data Access and Use Agreement.

---

## 5. Mandatory Citations & Acknowledgements (Pre-Committed)

- **NSRR:** Zhang GQ, Cui L, Mueller R, Tao S, Kim M, Rueschman M, Mariani S, Mobley D, Redline S. *The National Sleep Research Resource: towards a sleep data commons.* *J Am Med Inform Assoc.* 2018 Oct 1;25(10):1351–1358 (`doi:10.1093/jamia/ocy064`).
- **MESA Sleep:** Chen X, Wang R, Zee P, et al. *Sleep.* 2015;38(6):877–888 (`doi:10.5665/sleep.4732`), acknowledging NHLBI grant `R01HL098433` and MESA parent study support.
- **SHHS:** Quan SF, Howard BV, Iber C, et al. *Sleep.* 1997;20(12):1077–85 (`PMID: 9493915`), acknowledging NHLBI cooperative agreements `U01HL53916`, `U01HL53931`, `U01HL53934`, `U01HL53937`, `U01HL64360`, `U01HL53938`, `U01HL53940`, `U01HL53941`, and `U01HL63463`.
