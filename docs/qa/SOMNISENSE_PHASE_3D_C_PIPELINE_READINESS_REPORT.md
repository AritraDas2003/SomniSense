# SOMNISENSE — Phase 3D-C: Confirmatory Pipeline Readiness Report

**Phase:** 3D-C  
**Verdict:** **`PHASE 3D-C PASS WITH LIMITATIONS — CONFIRMATORY PIPELINE READY; NSRR MESA ACCESS NOT YET GRANTED`**  
**Execution Mode Verified:** `--dry-run` + `6/6` deterministic pytest suite passing (Synthetic **`UNIT TEST FIXTURES ONLY`**; zero real MESA PSGs present or evaluated).  

---

## 1. Explicit Governance & Access Status Statement

- **Has NSRR DUA approval been granted?** **NO.**
- **Do any MESA EDF, XML, or NSRR dataset files exist locally?** **NO** (`datasets/external/mesa` is absent; `inventory_status = "MESA_ACCESS_NOT_GRANTED"`).
- **Have any real MESA validation metrics been computed?** **NO.** Any numerical output produced during `--dry-run` (`windows_built = 67`, `eligible_primary_scored = 54`) comes exclusively from an ephemeral, in-memory **synthetic unit-test fixture** explicitly tagged `SYNTHETIC UNIT_TEST_FIXTURE_ONLY -- NOT REAL MESA DATA OR VALIDATION RESULTS` inside [dry_run_readiness.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/mesa/dry_run_readiness.json).

---

## 2. Implemented Research Pipeline (`scripts/qa/phase3d/mesa/`)

All MESA preparation modules reside strictly under `scripts/qa/phase3d/mesa/` with **zero modifications** to production services, Model C artifacts, Phase 3B SQE, Flyway migrations, or the read-only `SomniSense` prototype:

| Module | Verified Responsibility | Key Guardrails |
| :--- | :--- | :--- |
| [mesa_exceptions.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_exceptions.py) | Pre-registered deterministic exception rules for `0718`, `1013`, `2934`, `1738`, `6476` and EDF/XML duration mismatch quarantine | `1738`/`6476` pre-excluded from primary & kept in sensitivity; `abs(edf_dur - xml_dur) > 60s` quarantined |
| [mesa_edf_inventory.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_edf_inventory.py) | Dynamic EDF binary header & channel-alias scanner (`SpO2`, `HR`, `OxStatus`, auxiliary `DHR`/`Pleth`/`EKG`) | Zero hardcoded channel indices; validates `1 Hz` rate & physical units |
| [mesa_xml_parser.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_xml_parser.py) | Dual Compumedics Profusion (`<CMPStudyConfig>`) & NSRR Harmonized (`<PSGAnnotation>`) XML parser + equivalence checker | Explicitly preserves both `Hypopnea` (`30–50%`) and `Unsure` (`>50%`) |
| [mesa_oxstatus_parser.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_oxstatus_parser.py) | Non-destructive discrete `OxStatus` (`0/1/2/NaN`) audit parser | Never mutates raw physiological streams |
| [mesa_signal_reader.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_signal_reader.py) | Dynamic `1 Hz SpO2`, `HR`, and optional `OxStatus` extractor wired through frozen `classify_spo2_reading` & `classify_hr_reading` | Separate non-destructive `make_oxstatus_masked_branch` for sensitivity analysis |
| [mesa_label_harmonizer.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_label_harmonizer.py) | MESA respiratory event harmonizer tracking `>=3%` vs `>=4%` hypopneas, `Unsure`, `Periodic breathing`, and `SpO2 artifact` | Reuses shared union-merging & continuous epoch overlap contract |
| [mesa_window_builder.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_window_builder.py) | Causal `60s/10s` `FULL_SLEEP` Formulation C window builder + 7-branch target matrix | Imports shared `_sleep_partition_duration`, `_merged_sleep_event_overlap`, `_assign_binary_formulation_c` |
| [mesa_validation_runner.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/mesa_validation_runner.py) | `--dry-run` readiness verifier + post-approval confirmatory runner (`AUROC/AUPRC/ECE/Brier`, `2,000`-rep cluster bootstrap `seed=42`) | Aborts on hash mismatch; refuses non-dry-run with `exit code 2` when MESA data absent |
| [test_phase3d_c_mesa_pipeline.py](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/scripts/qa/phase3d/mesa/test_phase3d_c_mesa_pipeline.py) | Deterministic unit & synthetic-fixture test suite (`6/6` passed) | Synthetic fixtures isolated in `tmp_path` |

---

## 3. Verified Readiness Checks & Machine-Readable Artifacts

- **Dry-Run Execution (`--dry-run`):** Passed (`exit code 0`), writing:
  - [dry_run_readiness.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/mesa/dry_run_readiness.json)
  - [mesa_exception_policy.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/mesa/mesa_exception_policy.json)
  - [model_c_hash_manifest.json](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase3d/mesa/model_c_hash_manifest.json)
- **Non-Dry-Run Guard Verified:** Invoking `mesa_validation_runner` without `--dry-run` while `datasets/external/mesa` is missing exits cleanly with exit code `2` and `MESA_ACCESS_NOT_GRANTED`.
- **Training Reference Plumbing Verified:** Read-only `SomniSense` Phase 7 benchmark loaded cleanly (`96,659` eligible windows across `50` patients) during dry-run readiness verification.
- **Frozen Model C SHA-256 Verification (`5/5` Match):**
  - `feature_schema.json`: `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`
  - `inference.py`: `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`
  - `model_c_pipeline.joblib`: `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`
  - `model_manifest.json`: `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`
  - `model_metadata.json`: `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714`

---

## 4. Documented Limitations & Next Human Action

1. **Pending Governance Gate:** Confirmatory MESA evaluation (`N <= 2,056`) cannot execute until an authorized human applicant completes [SOMNISENSE_PHASE_3D_C_NSRR_APPLICATION_SUPPORT_MESA.md](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_C_NSRR_APPLICATION_SUPPORT_MESA.md), receives signed NSRR DUA approval, and downloads MESA locally following [SOMNISENSE_PHASE_3D_C_MESA_DATA_ACQUISITION_CHECKLIST.md](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_C_MESA_DATA_ACQUISITION_CHECKLIST.md).
2. **Expected External Risks Pre-Registered (Not Yet Measured on Real MESA):** Nonin 8000 vs Embla pulse-oximetry smoothing differences (`hr_sampled_rmssd`, `hr_mean_absolute_diff`, `spo2_time_below_95`), `OxStatus` reliability variance, and Phase 3B apnea-resaturation rejection sensitivity will be measured strictly post-approval without altering Model C v1.0.0.
