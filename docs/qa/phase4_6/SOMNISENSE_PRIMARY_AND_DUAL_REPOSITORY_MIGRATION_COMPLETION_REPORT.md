# SOMNISENSE — Primary Repository Migration & Dual-Repository Integration Completion Report

**Execution Date:** 2026-11-30  
**Primary Owner:** Debjit Ghosh (`lordsins000`)  
**Team Collaborator:** Aritra Das (`AritraDas2003`)  
**Workspace:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`  
**Verified Base Commit (Pre-Migration):** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`  
**Verified Final `stage4` Commit:** `21593a856e78364171ba6845aac2b444fcb45fa6`  
**Verified Integrated `main` Commit:** `4ae582a34e94ceabbcfa3237f605755c14d26b05`  
**Overall Migration Verdict:** **PASS**

---

## 1. Executive Summary

The approved ownership migration and dual-repository integration for **SOMNISENSE** executed cleanly with zero history loss, zero secret exposure, and full preservation of both Debjit Ghosh's independent primary repository and Aritra Das's team collaboration repository:

1. Created standalone private primary repository `https://github.com/lordsins000/SomniSense-Minor-Project-Final` (`isFork: false`, `isPrivate: true`, `viewerPermission: ADMIN`, default branch `main`).
2. Excluded `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` (`11,992,134` bytes) from Git tracking via `.gitignore` while keeping the evidence CSV locally on disk.
3. Organized all `321` accumulated Phase 4.2B–4.6 working-tree changes into `6` clean logical commits authored by `Debjit Ghosh` on `stage4/continuous-monitoring-simulator` (`63c0b30c..21593a85`).
4. Merged `stage4/continuous-monitoring-simulator` (`21593a85`) with `team/main` (`fab7d3da`, Anurag Roy) on integrated `main` (`4ae582a3`) via `--no-ff`, preserving both ancestry lines while retaining the official integrated `README.md`.
5. Configured `origin` -> `lordsins000/SomniSense-Minor-Project-Final`, `team` -> `AritraDas2003/SomniSense`, and `archive-fork` -> `lordsins000/SomniSense`.
6. Pushed `main` and `stage1`–`stage4` to `origin`, fast-forward synced `stage4/continuous-monitoring-simulator` (`63c0b30c..21593a85`) to `team`, left `team/main` (`fab7d3d`) and `team/feature/live-monitoring-ui` (`015e9de`) untouched, and invited `AritraDas2003` with `write` (push) access to `origin`.
7. Verified repository metadata, branch heads, frozen Model C artifacts, Sensor Quality Engine `phase3b_sqe:1.0.1`, Flyway `V1`–`V8`, secret/email exclusions, read-only prototype safety, and live five-service container health.

---

## 2. Safeguards & Backups Taken Before Mutation

| Safeguard Artifact | Location | Observed Size / Scope | Verification Result |
|---|---|---|---|
| PostgreSQL Database Dump | `backups/somnisense_db_20261130_160809.dump` | `44,738` bytes | Present on disk; ignored via `.gitignore` (`backups/`) |
| Full Local Git Bundle | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_PreMigration_Backup.bundle` | `16,157,991` bytes, `18` refs | `git bundle verify` passed (`bundle is okay`) |
| Read-Only Prototype Copy | `C:\Users\LORD\Downloads\Minor_Project\SomniSense` | `HEAD = e40edd2b15822bc06b531b8cbca5c1b291c95a31` | Strictly untouched throughout migration |

---

## 3. Remote Fetch & Upstream Inspection (`fab7d3d` & `015e9de`)

Fetches executed cleanly without `--prune` against prior remotes:

- `team/main` (`fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe`, parent `47ee5a725a263e3c7266aeabd1e3e198a18742b6`, author `Anurag Roy`, date `2026-11-29T13:55:39+05:30`, message `"just commiting"`): added a single `"."` line to placeholder `README.md`. Preserved intact in integrated `origin/main` ancestry without retaining the placeholder dot text.
- `team/feature/live-monitoring-ui` (`015e9de7e165ca80b013a530e524f481f291ad58`, parent `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`, author `Aritra Das`, date `2026-11-29T18:21:21+05:30`, message `"feat(frontend): add live patient monitoring workspace"`): selectively integrated into `stage4` during Phase 4.2B; original branch left untouched on `team`.

---

## 4. Data-Governance & Secret Exclusion Compliance

- Added `/docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` at line `28` of `.gitignore`.
- Verified via `git check-ignore -v`:
  - `.env.docker` -> matched `.gitignore:8:.env.docker`
  - `backups/somnisense_db_20261130_160809.dump` -> matched `.gitignore:23:backups/`
  - `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` -> matched `.gitignore:28:/docs/qa/evidence/phase3d/ucddb_window_level_audit.csv`
- Confirmed `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` remains intact on local disk (`11,992,134` bytes) while absent from Git history.
- Scanned all tracked files (`git ls-files`):
  - Forbidden tracked paths matching `.env.docker`, `*.dump`, `datasets/`, `backups/`, `ucddb_window_level_audit.csv`, `node_modules/`, `dist/`, `target/`, or `.venv/`: **`0` matches**.
  - `.env.docker` credential/secret values found in tracked files: **`0` hits**.
  - Local Git noreply email string found in tracked files: **`0` hits**.

---

## 5. Git Attribution & Documentation Updates

- Configured repository-local Git identity cleanly without rewriting historical Stage 1–4 commits (`63c0b30c` and earlier):
  - `git config --local user.name` = `Debjit Ghosh`
  - `git config --local user.email` = `<ACCOUNT_ID>+lordsins000@users.noreply.github.com` (account ID masked in documentation)
- Verified all `6` new commits under `63c0b30c..21593a85` record author `Debjit Ghosh` and match the configured noreply pattern (`all_6_commits_match_noreply=True`).
- Updated `README.md` before staging:
  - **Section 1:** Documented `lordsins000/SomniSense-Minor-Project-Final` as official primary remote (`origin`) and `AritraDas2003/SomniSense` as secondary collaboration remote (`team`).
  - **Section 11:** Added collaborator attribution note acknowledging `lordsins000` repository stewardship and `Anurag Roy` (`fab7d3d`) contribution preservation.
  - **Section 12:** Updated clone/pull/contribution workflow guidance for dual-repository operations.

---

## 6. Logical Commit Ledger (`stage4/continuous-monitoring-simulator`)

Aggregate diff across `63c0b30c..21593a85`: **`321 files changed, 62753 insertions(+), 1366 deletions(-)`**, leaving `0` pending modified/untracked files at completion of Phase 5.

| Order | Commit Hash | Files | Commit Message | Scope |
|---|---|---|---|---|
| 1 | `836eef7f0678628bb5e1eaaf595027e94ae1d1f1` | `74` | `feat(core): complete continuous sleep monitoring integration` | Backend (`V7`–`V8`, SQE DTOs, backfill/scheduler hardening, tests), AI service (`sensor_quality.py`, schema/tests), core QA runner scripts |
| 2 | `20f3099c1f45ea7f4973caa34b5485e55ac18227` | `27` | `feat(frontend): integrate continuous monitoring workspace` | Integrated patient monitoring workspace, SQE/uncalibrated safeguards, Vitest suite |
| 3 | `8fa1822f1e354ae58eff06130505a9f4091c2794` | `24` | `build(deploy): add reproducible five-service Docker deployment` | `compose.yaml`, service `Dockerfile` / `.dockerignore`, Nginx config, `.env.docker.example`, `scripts/docker/*` |
| 4 | `c2426c6d95a32c4053d7436d2410824438bedafe` | `18` | `docs(project): add official README and team handover documentation` | `.gitignore`, updated `README.md`, onboarding, handover, and demo preparation guides |
| 5 | `1fd8b7d73b2d5fe87b79aaa57e544a24d8f42cd0` | `95` | `docs(qa): publish Phase 4 release and acceptance reports` | Phase 3–4.6 technical audits, release candidate & acceptance reports |
| 6 | `21593a856e78364171ba6845aac2b444fcb45fa6` | `83` | `test(evidence): add approved system QA evidence` | Approved QA test logs, JSON/CSV summaries (excluding UCDDB CSV), screenshots |

---

## 7. Integrated `main` Branch Merge Topology

- Created local `main` from fetched `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` (no pre-existing local `main` existed).
- Executed `git merge --no-ff stage4/continuous-monitoring-simulator`.
- Resolved the single expected conflict on `README.md` in favor of `stage4`'s integrated `README.md` (`c2426c6d`).
- **Resulting `main` Merge Commit:** `4ae582a34e94ceabbcfa3237f605755c14d26b05`
  - **Parents:** `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` (first parent) and `21593a856e78364171ba6845aac2b444fcb45fa6` (second parent)
  - **Ancestry Check:** `git merge-base --is-ancestor fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe main` returned exit code `0`.
  - Returned checked-out working branch to `stage4/continuous-monitoring-simulator` (`21593a85`).

---

## 8. GitHub Repositories, Remotes & Collaborator Access Verification

### 8.1 Remote Configuration (`git remote -v`)

| Remote Name | URL | Role |
|---|---|---|
| `origin` | `https://github.com/lordsins000/SomniSense-Minor-Project-Final.git` | Authoritative Primary Repository (Debjit Ghosh) |
| `team` | `https://github.com/AritraDas2003/SomniSense.git` | Secondary Team Collaboration Repository (Aritra Das) |
| `archive-fork` | `https://github.com/lordsins000/SomniSense.git` | Historical Preserved Fork Archive |

### 8.2 Verified GitHub Repository Metadata (`gh repo view`)

| Repository | Owner | Visibility | Fork Status | Default Branch | `viewerPermission` | Description |
|---|---|---|---|---|---|---|
| `lordsins000/SomniSense-Minor-Project-Final` | `lordsins000` | Private (`isPrivate: true`) | Standalone (`isFork: false`) | `main` | `ADMIN` | `AI-Assisted Sleep Apnea Monitoring & Guidance System \| MCA Minor Project` |
| `AritraDas2003/SomniSense` | `AritraDas2003` | Public (`isPrivate: false`) | Standalone (`isFork: false`) | `main` | `WRITE` | `Somni sense project repo` |
| `lordsins000/SomniSense` | `lordsins000` | Public (`isPrivate: false`) | Fork (`isFork: true`) | `main` | `ADMIN` | `Somni sense project repo` |

### 8.3 Collaborator & Invitation State (`origin`)

- Active collaborator: `lordsins000` (`role_name: admin`, full `admin/maintain/push/triage/pull`).
- Pending invitation: Invitation ID `347429382` issued `2026-11-30T15:10:34Z` for **`AritraDas2003`** with **`permissions: "write"`** (`push` access). Pending Aritra Das's acceptance on GitHub.

### 8.4 Remote Head Verification (`git ls-remote --heads`)

| Branch | `origin` (`lordsins000/SomniSense-Minor-Project-Final`) | `team` (`AritraDas2003/SomniSense`) | `archive-fork` (`lordsins000/SomniSense`) | Status |
|---|---|---|---|---|
| `main` | `4ae582a34e94ceabbcfa3237f605755c14d26b05` | `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` | `47ee5a725a263e3c7266aeabd1e3e198a18742b6` | `origin/main` integrated; `team/main` untouched |
| `stage4/continuous-monitoring-simulator` | `21593a856e78364171ba6845aac2b444fcb45fa6` | `21593a856e78364171ba6845aac2b444fcb45fa6` | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` | Dual-synced (`origin` == `team`) |
| `stage3/fastapi-model-c-integration` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | Matched |
| `stage2/prediction-persistence` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | Matched |
| `stage1/frontend-spring-boot-integration` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | Matched |
| `feature/live-monitoring-ui` | N/A | `015e9de7e165ca80b013a530e524f481f291ad58` | N/A | Preserved untouched on `team` |

Local tracking branches confirmed via `git branch -vv`:
- `* stage4/continuous-monitoring-simulator` tracks `origin/stage4/continuous-monitoring-simulator` (`21593a8`)
- `main` tracks `origin/main` (`4ae582a`)

---

## 9. Core Component & Runtime Verification

### 9.1 Frozen Model C v1.0.0 (`ai-service/artifacts/model_c/`)

Git history check (`git log --oneline -5 -- ai-service/artifacts/model_c/`) confirmed only Stage 3 commit `398b41d` (`feat(ai): integrate frozen Model C inference sidecar`) ever touched Model C artifacts.

| File | Observed On-Disk Bytes | Observed Disk SHA-256 | Manifest / Normalization Note |
|---|---|---|---|
| `model_c_pipeline.joblib` | `1553` | `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca` | Exact match to `model_manifest.json` |
| `feature_schema.json` | `7634` | `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7` | Exact match to `model_manifest.json` |
| `model_metadata.json` | `5190` | `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714` | Exact match to `model_manifest.json` |
| `model_manifest.json` | `1667` | `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418` | Intact |
| `inference.py` | `11064` (Windows CRLF) / `10774` (LF) | `1e121ebb564ff87e6cfe0e8073b8414d85cb4cbd9e05db9c597d9ef045a46c19` (disk) / `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb` (LF) | Exact match to `model_manifest.json` (`eeae1f80...`, `10774` bytes) after CRLF-to-LF normalization |

### 9.2 Sensor Quality Engine & Flyway Migrations

- **Sensor Quality Engine:** `ai-service/app/sensor_quality.py` line `31` verifies `QUALITY_ENGINE_VERSION = "phase3b_sqe:1.0.1"`.
- **Flyway Schema Migrations (`backend/src/main/resources/db/migration/`):** All `8` migrations (`V1` through `V8`) remain intact:
  - `V1__baseline.sql`
  - `V2__device_assignment_active_uniqueness.sql`
  - `V3__monitoring_session_active_uniqueness.sql`
  - `V4__sensor_reading_indexes.sql`
  - `V5__predictions_indexes_and_simulator_runs.sql`
  - `V6__inference_jobs_and_simulation_leases.sql`
  - `V7__phase3a_late_data_and_backfill.sql`
  - `V8__phase3c_sensor_quality_metadata.sql`

### 9.3 Live Five-Service Container Runtime Health Check

Executed `.\scripts\docker\health-check.ps1 -TimeoutSeconds 30` (non-destructive, preserving active volumes):

- `[health] postgres => healthy`
- `[health] ai-service => healthy`
- `[health] simulator-worker => healthy`
- `[health] backend => healthy`
- `[health] frontend => healthy`
- `[health] Public endpoints verified: /healthz (200) and /api/v1/health (UP).`

---

## 10. Dual-Repository Team Operating Workflow

1. **Authoritative Source (`origin`):** `https://github.com/lordsins000/SomniSense-Minor-Project-Final` hosts official `main` (`4ae582a`) and active integration branch `stage4/continuous-monitoring-simulator` (`21593a8`).
2. **Secondary Team Mirror (`team`):** `https://github.com/AritraDas2003/SomniSense` receives synchronized feature/integration pushes on `stage4/continuous-monitoring-simulator` while leaving `team/main` and `team/feature/live-monitoring-ui` governed solely by Aritra's repository permissions.
3. **Collaborator Activation:** Once Aritra Das accepts invitation ID `347429382` on GitHub, he holds direct `write` (push) access to `lordsins000/SomniSense-Minor-Project-Final`.
4. **Post-Verification Report Note:** This completion report (`docs/qa/phase4_6/SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md`) was written after Phase 12 verification so the already-pushed commit hashes (`21593a8` and `4ae582a`) remained unaltered on both remotes during audit. Commit and push it to `origin` and `team` in a routine follow-up `docs(qa)` commit whenever ready.
