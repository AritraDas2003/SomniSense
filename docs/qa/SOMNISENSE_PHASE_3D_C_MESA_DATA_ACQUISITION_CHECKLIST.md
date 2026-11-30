# SOMNISENSE — Phase 3D-C: MESA Data Acquisition Checklist

**Target Root Directory (Git-Ignored via `datasets/`):** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team\datasets\external\mesa\`  
**Access Gate:** **BLOCKED PENDING NSRR DUA APPROVAL** (`MESA_ACCESS_NOT_GRANTED`) — Do **not** run download commands until formal written NSRR DUA approval and NSRR access token issuance.

---

## Step-by-Step Operational Acquisition Checklist (Post-Approval Only)

- [ ] **1. NSRR Account & Data Use Agreement (DUA) Approval**
  - Create verified account at `https://sleepdata.org/` using academic/institutional credentials.
  - Submit Data Access Request for **MESA** using [SOMNISENSE_PHASE_3D_C_NSRR_APPLICATION_SUPPORT_MESA.md](file:///c:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PHASE_3D_C_NSRR_APPLICATION_SUPPORT_MESA.md) after filling all `[TO BE PROVIDED BY APPLICANT]` fields.
  - Complete institutional signatory review and obtain written NSRR DUA approval confirmation.

- [ ] **2. Storage & Git Hygiene Verification**
  - Confirm `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team\datasets\` remains ignored by Git (`git check-ignore datasets/external/mesa`).
  - Confirm sufficient free disk space before download (verified pre-check: `149.17 GB` / `~138.9 GiB` free on `C:`).
  - Never copy MESA files into `SomniSense` (read-only prototype), `ai-service/`, `backend/`, or `frontend/`.

- [ ] **3. Authorized NSRR CLI Setup (`nsrr` Ruby Gem / Token)**
  - Retrieve authorized NSRR download token from `https://sleepdata.org/token`.
  - Install official NSRR CLI (`gem install nsrr`) in a controlled operator shell (no credentials saved inside this Git repository).

- [ ] **4. Download Required Subdirectories ONLY**
  - Download open official manuals/documentation:
    - `nsrr download mesa/documentation --shallow`
  - Download restricted PSG EDFs & Profusion/NSRR XMLs + harmonized CSV dictionaries (post-approval only):
    - `nsrr download mesa/polysomnography/edfs`
    - `nsrr download mesa/polysomnography/annotations-events-profusion`
    - `nsrr download mesa/polysomnography/annotations-events-nsrr`
    - `nsrr download mesa/datasets` (optional phenotype / harmonized AHI covariates for subgroup stratification)

- [ ] **5. Post-Download Local Integrity & Inventory Audit**
  - Verify EDF/XML parity across expected subjects (`<= 2,056` PSGs), paying specific attention to documented records `0718`, `1013`, `2934`, `1738`, and `6476`.
  - Verify XML cross-format equivalence (`annotations-events-profusion/` vs `annotations-events-nsrr/`) using `compare_profusion_and_nsrr_xml`.
  - Verify SHA-256 / file integrity via NSRR CLI re-sync (`nsrr download ...` verifies checksums automatically).

- [ ] **6. Execute Pre-Registered Confirmatory Pipeline**
  - First run `--dry-run` to confirm zero drift on the 5 frozen Model C SHA-256 checksums.
  - Run authorized confirmatory command:
    ```powershell
    C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe -m scripts.qa.phase3d.mesa.mesa_validation_runner --mesa-root datasets/external/mesa --output-dir docs/qa/evidence/phase3d/mesa
    ```

- [ ] **7. Governance & Data Retention Compliance**
  - Keep raw MESA EDF/XML files strictly on approved encrypted local workstation storage.
  - Never redistribute raw MESA EDF/XML files, re-identify subjects, or publish participant-level screenshots/raw traces.
