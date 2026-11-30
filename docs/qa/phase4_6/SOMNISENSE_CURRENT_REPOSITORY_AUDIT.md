# SOMNISENSE — Current Repository Audit Report

**Audit Date:** 2026-11-30T21:31+05:30  
**Audit Mode:** Strictly Read-Only Inspection (`0` Git mutations, `0` code/model/schema/volume changes, `0` secret disclosures)  
**Workspace:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`  
**Project Owner:** Debjit Ghosh (`lordsins000`)  
**Checked-Out Branch:** `stage4/continuous-monitoring-simulator`  
**Local `HEAD`:** `e7272fece8ec6fe44480d2299a886a664277bc08`  
**Local `main`:** `c4942a694744099fca30e4f6a5ce973305e95e72`  
**Overall Audit Verdict:** **PASS WITH LIMITATIONS** *(Committed repository integrity, dual-remote synchronization, ownership, exclusions, Model C, and Flyway `V1`–`V8` all PASS cleanly; verdict carries limitations solely because the newly updated six-file team documentation set, its team-structure report, and this audit report remain uncommitted locally, and collaborator invitation `347429382` awaits acceptance.)*

---

## 1. Workspace, Active Branch & Tracking Configuration

| Property | Observed Value | Status |
|---|---|---|
| Working Directory | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` | Verified |
| Current Branch | `stage4/continuous-monitoring-simulator` | Verified |
| Current `HEAD` | `e7272fece8ec6fe44480d2299a886a664277bc08` (`docs(qa): document primary repository migration completion`) | Verified (supersedes historical refs `21593a85` and `4ae582a3` as expected) |
| Active Tracking Upstream | `origin/stage4/continuous-monitoring-simulator` (`git status -sb` shows clean branch tracking, neither ahead nor behind `origin` in commits) | Verified |

### Local Branches (`git branch -vv`)

| Local Branch | Commit Hash | Configured Tracking Upstream | Last Commit Subject |
|---|---|---|---|
| `* stage4/continuous-monitoring-simulator` | `e7272fe` | `origin/stage4/continuous-monitoring-simulator` | `docs(qa): document primary repository migration completion` |
| `main` | `c4942a6` | `origin/main` | `Merge branch 'stage4/continuous-monitoring-simulator'` |
| `stage3/fastapi-model-c-integration` | `113b131` | `team/stage3/fastapi-model-c-integration` | `docs(stage3): mark pre-implementation audit historical and use portable ai-service venv` |
| `stage2/prediction-persistence` | `9588050` | `team/stage2/prediction-persistence` | `docs(api): reconcile README contract test counts for Stage 2` |
| `stage1/frontend-spring-boot-integration` | `5baaefb` | `team/stage1/frontend-spring-boot-integration` | `docs(integration): document permanent workspace migration` |

*(Note: `stage1`, `stage2`, and `stage3` local branches retain their earlier `team/*` tracking pointers, though identical commits exist on `origin/*` and `archive-fork/*`.)*

---

## 2. Repository Topology & GitHub Inspection (`gh`)

### Configured Git Remotes (`git remote -v`)

| Remote Name | Fetch / Push URL | Role |
|---|---|---|
| `origin` | `https://github.com/lordsins000/SomniSense-Minor-Project-Final.git` | Official Primary Repository (Debjit Ghosh) |
| `team` | `https://github.com/AritraDas2003/SomniSense.git` | Secondary Team Collaboration Repository (Aritra Das) |
| `archive-fork` | `https://github.com/lordsins000/SomniSense.git` | Historical Preserved Fork Archive |

### Verified GitHub Repository Metadata (`gh repo view` / `gh api`)

| Repository | Owner | Visibility | Fork Status | Default Branch | `viewerPermission` | Last `pushedAt` |
|---|---|---|---|---|---|---|
| `lordsins000/SomniSense-Minor-Project-Final` | `lordsins000` | Private (`isPrivate: true`) | Standalone (`isFork: false`) | `main` | `ADMIN` | `2026-11-30T15:25:30Z` |
| `AritraDas2003/SomniSense` | `AritraDas2003` | Public (`isPrivate: false`) | Standalone (`isFork: false`) | `main` | `WRITE` | `2026-11-30T15:24:52Z` |
| `lordsins000/SomniSense` | `lordsins000` | Public (`isPrivate: false`) | Fork (`isFork: true`) | `main` | `ADMIN` | `2026-11-27T07:24:18Z` |

- **Collaborators (`origin`):** `lordsins000` (`role_name: admin`, full `admin/maintain/push/triage/pull`).
- **Pending Invitations (`origin`):** Invitation ID `347429382` (created `2026-11-30T15:10:34Z`) for **`AritraDas2003`** with **`permissions: "write"`**.

---

## 3. Local vs Remote Branch Head Comparison (`git ls-remote --heads`)

| Branch | Local Head | `origin` | `team` | `archive-fork` | Divergence Summary |
|---|---|---|---|---|---|
| `main` | `c4942a694744099fca30e4f6a5ce973305e95e72` | `c4942a694744099fca30e4f6a5ce973305e95e72` | `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` | `47ee5a725a263e3c7266aeabd1e3e198a18742b6` | Local == `origin/main`; `origin/main` is `28` commits ahead / `0` behind `team/main` (intentionally unmerged into `team/main`). |
| `stage4/continuous-monitoring-simulator` | `e7272fece8ec6fe44480d2299a886a664277bc08` | `e7272fece8ec6fe44480d2299a886a664277bc08` | `e7272fece8ec6fe44480d2299a886a664277bc08` | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` | Local == `origin` == `team`; `7` commits ahead / `0` behind frozen `archive-fork`. |
| `stage3/fastapi-model-c-integration` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | `113b131e072ebb3afb504e952e4ce1b4e50c7add` | Exact 4-way match. |
| `stage2/prediction-persistence` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | `95880508f84dc830fb4d49b29618bee1e73d20c9` | Exact 4-way match. |
| `stage1/frontend-spring-boot-integration` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | `5baaefb254e059386d6fa2fdf19350146e3fc1a4` | Exact 4-way match. |
| `feature/live-monitoring-ui` | *(No local branch)* | *(Not pushed)* | `015e9de7e165ca80b013a530e524f481f291ad58` | *(Absent)* | Remote-only branch on `team` (`1` commit ahead / `7` behind `stage4`, selectively integrated in Phase 4.2B). |

- **Local-only committed commits vs `origin`:** `0`.
- **Remote-only commits on `origin` vs local:** `0`.
- **Remote-only commit on `team`:** `015e9de7e165ca80b013a530e524f481f291ad58` (`team/feature/live-monitoring-ui`, Aritra Das, selectively integrated earlier).

### Primary `main` Release Baseline Verification (`c4942a694744099fca30e4f6a5ce973305e95e72`)

- Ancestor checks (`git merge-base --is-ancestor`, all exit `0`):
  - `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` (Anurag Roy commit on `team/main`): **Present in ancestry**.
  - `21593a856e78364171ba6845aac2b444fcb45fa6` (Stage 4 RC1 evidence commit): **Present in ancestry**.
  - `e7272fece8ec6fe44480d2299a886a664277bc08` (Primary migration completion report commit): **Present in ancestry**.
- Tree checks (`git ls-tree -r --name-only main`) confirmed `main` contains:
  - `compose.yaml`
  - `README.md`
  - `docs/qa/phase4_5/SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md`
  - `docs/qa/phase4_6/SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md`
  - `ai-service/artifacts/model_c/model_c_pipeline.joblib`
  - `backend/src/main/resources/db/migration/V8__phase3c_sensor_quality_metadata.sql`

---

## 4. Git Working-Tree & Pending Documentation Classification

- **Staged changes (`git diff --cached --stat`):** `0` files staged.
- **Whitespace / conflict check (`git diff --check`):** Clean exit (`0` whitespace errors or conflict markers; one harmless Windows `LF will be replaced by CRLF` advisory printed for `TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md`).
- **Modified tracked files (`6` files, `76 insertions(+), 68 deletions(-)`):**
  1. [`README.md`](../../../README.md) (`+7/-7`)
  2. [`docs/team/SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](../../team/SOMNISENSE_DEMONSTRATION_RUNBOOK.md) (`+8/-8`)
  3. [`docs/team/SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md`](../../team/SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md) (`+5/-5`)
  4. [`docs/team/TEAM_HANDOVER_GUIDE.md`](../../team/TEAM_HANDOVER_GUIDE.md) (`+6/-6`)
  5. [`docs/team/TEAM_RELEASE_CHECKLIST.md`](../../team/TEAM_RELEASE_CHECKLIST.md) (`+2/-2`)
  6. [`docs/team/TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md`](../../team/TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md) (`+48/-40`)
- **Untracked files prior to this audit (`1` file):**
  - [`docs/qa/phase4_6/SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md`](SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md) (`6,425` bytes)
- **Untracked file created by this audit (`1` file):**
  - `docs/qa/phase4_6/SOMNISENSE_CURRENT_REPOSITORY_AUDIT.md` (this report)
- **Link & Team Consistency Check:** `0` broken relative Markdown links (`doc_broken_links=0`) verified across all `6` modified team docs plus `SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md`.

---

## 5. Commit Attribution Verification

- **Local repository Git configuration:**
  - `user.name` = `Debjit Ghosh`
  - `user.email` = `<ACCOUNT_ID>+lordsins000@users.noreply.github.com` *(numeric account ID masked in output; verified matching regex `^\d+\+lordsins000@users\.noreply\.github\.com$`)*
- **New commit verification (`63c0b30c..e7272fe` + `main` merge commits `4ae582a` and `c4942a6`):**
  - All `7` new commits on `stage4/continuous-monitoring-simulator` (`836eef7f`, `20f3099c`, `8fa1822f`, `c2426c6d`, `1fd8b7d7`, `21593a85`, `e7272fec`) and both `main` merge commits (`4ae582a3`, `c4942a69`) identically carry `Debjit Ghosh` and the masked `lordsins000` GitHub noreply email (`7/7` match, `main_merge_matches_owner=True`).
  - Historical `fab7d3d` preserves `Anurag Roy`, and earlier Stage 1–4 history (`63c0b30c` and prior) remains untouched.

---

## 6. Model C & Database Migration Integrity Status

### Model C Artifacts (`ai-service/artifacts/model_c/`)

- **Working-tree status:** `model_c_uncommitted_changes=0` (`inference.cpython-314.pyc` inside `__pycache__/` is ignored via `.gitignore`).
- **Disk & Manifest SHA-256 Verification (`model_manifest.json`):**

| File | On-Disk Size (Bytes) | Verified SHA-256 | Status vs Manifest |
|---|---|---|---|
| `model_c_pipeline.joblib` | `1553` | `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca` | Exact match (`True`) |
| `feature_schema.json` | `7634` | `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7` | Exact match (`True`) |
| `model_metadata.json` | `5190` | `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714` | Exact match (`True`) |
| `model_manifest.json` | `1667` | *(Manifest index file)* | Intact on disk |
| `inference.py` | `11064` | `1e121ebb564ff87e6cfe0e8073b8414d85cb4cbd9e05db9c597d9ef045a46c19` (disk CRLF) | Matches manifest `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb` after CRLF-to-LF normalization (`lf_normalized_match=True`) |

*(Note: Upstream `model_manifest.json` also lists `README.md` and `tests/test_*.py` from original Phase 7 packaging; Stage 3 intentionally integrated only the `5` runtime/model files above into `ai-service/artifacts/model_c/`, unchanged since Stage 3.)*

### Flyway Database Migrations (`backend/src/main/resources/db/migration/`)

- **Migration count:** `8` files (`flyway_uncommitted_changes=0`):
  - `V1__baseline.sql` (`6047` bytes)
  - `V2__device_assignment_active_uniqueness.sql` (`662` bytes)
  - `V3__monitoring_session_active_uniqueness.sql` (`608` bytes)
  - `V4__sensor_reading_indexes.sql` (`696` bytes)
  - `V5__predictions_indexes_and_simulator_runs.sql` (`2467` bytes)
  - `V6__inference_jobs_and_simulation_leases.sql` (`2418` bytes)
  - `V7__phase3a_late_data_and_backfill.sql` (`1358` bytes)
  - `V8__phase3c_sensor_quality_metadata.sql` (`852` bytes)

---

## 7. Secret & Generated-File Exclusion Checks

- **Tracked forbidden-path scan (`git ls-files`):** **`0`** matches for `.env.docker`, `*.dump`, `*.bak`, `datasets/`, `backups/`, `ucddb_window_level_audit.csv`, `node_modules/`, `dist/`, `target/`, `build/`, `.venv/`, `venv/`, or `__pycache__/`.
- **`.env.docker` secret scan against tracked files:** **`0`** credential/secret hits in `git ls-files` (secrets never printed).
- **`git check-ignore -v` verification:** Confirmed active ignore rules cover `.env.docker` (`.gitignore:8`), `backups/somnisense_db_20261130_160809.dump` (`.gitignore:23`), `/docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` (`.gitignore:28`), `ai-service/.venv/pyvenv.cfg` (`.gitignore:16`), `ai-service/artifacts/model_c/__pycache__/inference.cpython-314.pyc` (`.gitignore:13`), `frontend/node_modules` (`frontend/.gitignore:12`), `frontend/dist` (`frontend/.gitignore:15`), and `backend/target` (`backend/.gitignore:2`).

---

## 8. Outstanding Problems / Open Items

1. **Uncommitted Documentation Changes (Local Only):** Six modified team documentation files plus `SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md` (and this audit report `SOMNISENSE_CURRENT_REPOSITORY_AUDIT.md`) are not yet committed or pushed to `origin` / `team`.
2. **Pending Collaborator Acceptance:** Invitation ID `347429382` granting `AritraDas2003` `write` access to `lordsins000/SomniSense-Minor-Project-Final` remains pending acceptance on GitHub.
3. **Minor Local Metadata Observations (Non-Blocking):**
   - Local branches `stage1`, `stage2`, and `stage3` still point their local `upstream` ref at `team/*` rather than `origin/*`.
   - `docs/team/TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md` currently uses LF line endings in the working tree while Git on Windows expects CRLF conversion on next stage (`git diff --check` clean).

---

## 9. Recommended Next Actions

1. **Publish Approved Documentation Updates:** Review the `6` modified team docs, `SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md`, and this audit report; stage explicitly by path (never `git add .`), commit on `stage4/continuous-monitoring-simulator`, push to `origin` and `team`, merge into local `main`, and push to `origin/main` only (preserving `team/main` untouched).
2. **Confirm Collaborator Access & Team Onboarding:** Have `AritraDas2003` accept GitHub invitation `347429382`, and have all four teammates complete independent repository setup and sign-off in `docs/team/TEAM_HANDOVER_GUIDE.md`.
3. **Optional Local Housekeeping:** Run `git branch --set-upstream-to=origin/<branch> <branch>` on `stage1`–`stage3` if uniform `origin` upstream tracking is desired across all local branches.
