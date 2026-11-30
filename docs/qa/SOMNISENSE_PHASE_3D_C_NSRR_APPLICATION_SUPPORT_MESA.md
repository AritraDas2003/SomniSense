# SOMNISENSE — Phase 3D-C: NSRR Application Support Packet (MESA Sleep)

**Status:** Draft Support Template — Must Be Completed & Submitted by an Authorized Human Investigator  
**Portal:** `https://sleepdata.org/datasets/mesa` (National Sleep Research Resource)  
**Compliance Note:** All applicant identity, supervisor, institution, IRB, and signatory fields are explicitly marked `[TO BE PROVIDED BY APPLICANT]` and MUST NOT be fabricated.

---

## 1. Applicant, Institutional & Regulatory Details

| Application Field | Value / Required Entry |
| :--- | :--- |
| Full Legal Name (Applicant / Submitter) | `[TO BE PROVIDED BY APPLICANT]` |
| Academic Title / Role | `[TO BE PROVIDED BY APPLICANT]` |
| Institutional Email Address | `[TO BE PROVIDED BY APPLICANT]` |
| Institution / University / Organization | `[TO BE PROVIDED BY APPLICANT]` |
| Department / Faculty | `[TO BE PROVIDED BY APPLICANT]` |
| Faculty Advisor / Principal Investigator (PI) | `[TO BE PROVIDED BY APPLICANT]` |
| PI Email & Institutional Affiliation | `[TO BE PROVIDED BY APPLICANT]` |
| Institutional Signing Official (for NSRR DUA) | `[TO BE PROVIDED BY APPLICANT]` |
| IRB / Ethics Determination / Exemption Number | `[TO BE PROVIDED BY APPLICANT]` |
| Country / Jurisdiction of Data Processing | `[TO BE PROVIDED BY APPLICANT]` |

---

## 2. Project Title & Specific Aims (Ready-to-Use Research Text)

### Proposed Project Title
**External Confirmatory Validation of a Causal Two-Channel Pulse Oximetry Sleep Apnea Screening Model (SOMNISENSE Model C v1.0.0) Across Multi-Center Community Polysomnography in MESA Sleep**

### Research Objectives & Specific Aims
1. **Confirmatory External Discrimination & Calibration Assessment:** Evaluate the generalizability of an immutable, pre-trained 16-feature logistic regression model (`Model C v1.0.0`, operating on causal `60s` sliding windows updated at `10s` stride from native `1 Hz SpO2` and `1 Hz HR`) across MESA Sleep Exam 5 polysomnography (`N = 2,056`).
2. **Hardware-Transfer & Feature Shift Quantification (`Nonin 8000` vs `Embla RemLogic`):** Quantify population distribution shift (`PSI` and `KS` tests across all 16 predictors) and calibration error between MESA's community Nonin 8000 oximetry cohort and the original sleep-clinic training cohort (`Tao et al.` / `Embla` reference).
3. **Signal-Quality Gating & Subgroup Fairness Audit:** Evaluate heuristic signal-quality gating (`Phase 3B SQE`, plus `OxStatus` cross-audit) across demographic subgroups (age, sex, race/ethnicity) and respiratory-scoring sensitivity criteria (including AASM `3%` vs `4%` desaturation rules and combined `Hypopnea` + `Unsure` MESA tags).

---

## 3. Data Requested & Scientific Justification

- **Requested Dataset Components (`MESA Sleep`):**
  1. `polysomnography/edfs/` (`SpO2`, `HR`, `OxStatus`, and montage header verification) — needed strictly to extract `1 Hz SpO2` and `1 Hz HR` waveforms without hardware upsampling/downsampling distortion.
  2. `polysomnography/annotations-events-profusion/` and `polysomnography/annotations-events-nsrr/` — needed strictly to construct gold-standard `30s` sleep-stage masks (`WAKE` vs `SLEEP`) and continuous `[start, end)` obstructive apnea / hypopnea event overlaps (combining MESA `Hypopnea` `30–50%` and `Unsure` `>50%` tags).
  3. `datasets/` harmonized sleep & phenotype summary CSVs (optional covariates: age, sex, race/ethnicity, `oahi3`/`oahi4`) — needed strictly for subgroup performance and bias stratification.
- **Commercial / Clinical Restriction Attestation:** This evaluation is an **offline academic minor-project / research validation study**. MESA data will **not** be used to train or fine-tune commercial models, re-identify participants, or redistribute recordings. No clinical deployment claim will be made without IRB/regulatory oversight.

---

## 4. Data Security, Storage & Safeguard Plan

- **Storage Location:** Password-protected, encrypted local research workstation under `[TO BE PROVIDED BY APPLICANT — DEVICE/ENCRYPTION DETAILS]`, stored inside a Git-ignored workspace path (`datasets/external/mesa/`).
- **Access Control:** Restricted strictly to `[TO BE PROVIDED BY APPLICANT — AUTHORIZED TEAM MEMBERS]`. No cloud upload, public Git commit, or third-party AI upload of raw EDF/XML waveforms.
- **Version Control Isolation:** `.gitignore` blocks `datasets/` commits; repository evidence stores only aggregate, non-PII statistical summaries (`metrics`, `PSI`, `confusion matrices`, `95% CIs`).
- **Destruction / Retention Plan:** Upon project completion or DUA expiration (`[TO BE PROVIDED BY APPLICANT — TIMELINE]`), all raw MESA files will be securely purged in accordance with NSRR DUA terms.
