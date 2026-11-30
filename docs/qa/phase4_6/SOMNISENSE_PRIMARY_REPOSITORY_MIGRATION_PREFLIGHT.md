# SOMNISENSE — Primary Repository Ownership Migration Preflight Audit

**Audit Date:** 2026-11-30  
**Execution Mode:** Strictly Read-Only Preflight Audit (`0` Git writes, `0` GitHub mutations, `0` secret disclosures)  
**Target Primary Owner:** Debjit Ghosh (`lordsins000`) -> Proposed `lordsins000/SomniSense-Minor-Project-Final`  
**Target Secondary / Team Reference Owner:** Aritra Das (`AritraDas2003`) -> `AritraDas2003/SomniSense`

---

## 1. Executive Summary

- **Overall Preflight Verdict:** **WARNING (READY WITH PRE-MIGRATION ACTIONS)**
- **Key Findings:**
  1. **Local Work Preserved (`PASS`):** `stage4/continuous-monitoring-simulator` at `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` holds all Phase 4.2B–4.6 code, Dockerisation, documentation, and QA reports across `86` `git status --short` entries (`321` individual paths expanded via `-uall`: `42` modified tracked, `279` untracked, `0` deleted, `0` staged).
  2. **Permissions (`PASS` on Debjit / `BLOCKED` on Aritra):** Authenticated `gh` session (`lordsins000`) has **`ADMIN`** permission on `lordsins000/SomniSense` and only **`WRITE`** permission on `AritraDas2003/SomniSense`.
  3. **Fork Topology Discovery (`WARNING`):** `lordsins000/SomniSense` is a **GitHub fork** (`isFork: true`, `parent: AritraDas2003/SomniSense`), whereas `AritraDas2003/SomniSense` is a standalone repository (`isFork: false`) whose remote `main` moved ahead to `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` (author `Anurag Roy`, 2026-11-29).
  4. **Data-Governance Blocker (`WARNING` / `REVIEW REQUIRED`):** `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` (`11,992,134` bytes, ~`11.44 MiB`) is currently **untracked and NOT ignored**, and contains `subject_id`-keyed derived window records from PhysioNet UCDDB. Both `lordsins000/SomniSense` and `AritraDas2003/SomniSense` are **Public** (`isPrivate: false`).
  5. **Git Attribution Warning (`WARNING`):** Both local and global `git config` currently use `user.name=LEARN` and `user.email=le***0@gmail.com`, not Debjit Ghosh (`lordsins000`).

---

## 2. Verified Local Repository Identity

| Property | Observed Value | Status |
|---|---|---|
| Working Directory | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` | **PASS** |
| Git Repository Root | `C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team` | **PASS** |
| Read-Only Prototype (`SomniSense`) | Untouched (`C:\Users\LORD\Downloads\Minor_Project\SomniSense`) | **PASS** |
| Current Branch | `stage4/continuous-monitoring-simulator` | **PASS** |
| Current `HEAD` | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` | **PASS** |
| Branch Upstream | `origin/stage4/continuous-monitoring-simulator` | **PASS** |
| Local Branches (`git branch -vv`) | `stage1/frontend-spring-boot-integration` (`5baaefb`), `stage2/prediction-persistence` (`9588050`), `stage3/fastapi-model-c-integration` (`113b131`), `stage4/continuous-monitoring-simulator` (`63c0b30`) | **PASS** |

---

## 3. Current Git Status & Pending Work Audit

- **Compact Counts (`git status --short` / `--porcelain=v2`):** `86` entries (`0` staged changes in `git diff --cached --stat`).
- **Expanded File Counts (`git status --porcelain=v2 -uall`):** `321` total files (`42` modified tracked [`2,665` insertions, `1,366` deletions], `279` untracked, `0` deleted, `0` renamed).
- **Breakdown by Top-Level Directory:**
  - `docs/`: `195` (Phase 3–4.6 QA reports, deployment guides, team onboarding docs, evidence, screenshots)
  - `scripts/`: `40` (`scripts/docker/*`, `scripts/qa/phase3d/*`, `phase3e/*`, `phase4_1/*`)
  - `backend/`: `38` (Flyway `V7`–`V8`, SQE metadata DTOs, backfill/scheduler hardening, `Dockerfile`, `.dockerignore`, tests)
  - `frontend/`: `30` (integrated live monitoring workspace, SQE/uncalibrated safeguards, `nginx.conf`, `Dockerfile`, `.dockerignore`, tests)
  - `ai-service/`: `12` (`sensor_quality.py`, schema/engine hardening, `Dockerfile`, `.dockerignore`, tests; frozen `artifacts/model_c/` unchanged)
  - `simulator-worker/`: `2` (`Dockerfile`, `.dockerignore`)
  - Root: `README.md` (`1`), `.gitignore` (`1`), `.env.docker.example` (`1`), `compose.yaml` (`1`)
- **Preservation Risk:** **LOW** during read-only inspection, **HIGH** if `git clean`, `git reset --hard`, or fresh clone without transferring untracked files is run before committing.

---

## 4. Current Remote Configuration

| Remote | Fetch / Push URL | Cached Local Tracking Refs (`git show-ref`) | Freshness Note |
|---|---|---|---|
| `origin` | `https://github.com/AritraDas2003/SomniSense.git` | `main` (`47ee5a7`), `stage1..4` (`63c0b30`) | **WARNING:** Cached `origin/main` is **stale** (`git fetch` not run per safety rules) |
| `personal` | `https://github.com/lordsins000/SomniSense.git` | `main` (`47ee5a7`), `stage1..4` (`63c0b30`) | Cached refs match live `personal` heads |

---

## 5. GitHub Repository Inspection Results (`gh` CLI v2.103.3)

`gh auth status` verified active keyring login as **`lordsins000`** (`repo`, `workflow`, `read:org`, `gist` scopes).

| Field | `lordsins000/SomniSense` (Candidate Primary) | `AritraDas2003/SomniSense` (Candidate Secondary) |
|---|---|---|
| URL | `https://github.com/lordsins000/SomniSense` | `https://github.com/AritraDas2003/SomniSense` |
| Owner | `lordsins000` | `AritraDas2003` |
| Name | `SomniSense` | `SomniSense` |
| Description | `"Somni sense project repo"` | `"Somni sense project repo"` |
| Visibility | **Public** (`isPrivate: false`) | **Public** (`isPrivate: false`) |
| Default Branch | `main` | `main` |
| Fork Status | **Fork** (`isFork: true`, parent `AritraDas2003/SomniSense`) | **Standalone** (`isFork: false`) |
| Viewer Permission | **`ADMIN`** (**PASS**) | **`WRITE`** (**NOT ADMIN**) |
| Last Pushed | `2026-11-27T07:24:18Z` | `2026-11-29T12:53:26Z` |
| `main` Remote HEAD (`ls-remote` / API) | `47ee5a725a263e3c7266aeabd1e3e198a18742b6` (`Aritra Das`, 2026-11-22) | `fab7d3da9eb2e75cef3d49beea2b8f8d00da5cfe` (`Anurag Roy`, 2026-11-29) |

---

## 6. Branch & History Comparison

- **Shared History (`PASS`):** Both repositories share exact common commit ancestry up through `47ee5a7` (`main` base) and identical `stage1/*` (`5baaefb`), `stage2/*` (`9588050`), `stage3/*` (`113b131`), and `stage4/continuous-monitoring-simulator` (`63c0b30c`) branches.
- **Remote Divergence on `AritraDas2003/SomniSense` (`WARNING`):**
  1. `main` advanced to `fab7d3d` (`Anurag Roy`, parent `47ee5a7`). *Note: Exact file diff inside `fab7d3d` was not fetched locally (`NOT VERIFIED` locally without `git fetch`).*
  2. `feature/live-monitoring-ui` (`015e9de`, `Aritra Das`, 2026-11-29) exists on `AritraDas2003/SomniSense` and was already selectively integrated into local `frontend/` during Phase 4.2B.
- **Usability of Debjit's Repository:** `lordsins000/SomniSense` already contains `stage1`–`stage4` (`63c0b30c`) and grants `ADMIN` permission, **but** carries `isFork: true` tied to `AritraDas2003/SomniSense`.

---

## 7. Security & `.gitignore` Findings (`PASS`)

- **Tracked Sensitive Files (`git ls-files`):** `0` `.env`, `.dump`, `node_modules`, `.venv`, `target/`, `dist/`, or `datasets/` files tracked (`.env.docker.example` template only).
- **`.gitignore` Verification (`git check-ignore -v`):** `.env`, `.env.docker`, `backups/*.dump`, `datasets/*`, `frontend/node_modules/`, `frontend/dist/`, `backend/target/`, and `.venv/` all actively ignored.
- **Secret Scan Across All `321` Pending Files:** **`0` secret matches** against `.env.docker` passwords/API keys.
- **Open Credential Reminder (`WARNING`):** Local workstation `SOMNISENSE_ADMIN_PASSWORD` rotation remains a separate manual runtime task (`POST /api/v1/auth/password`).

---

## 8. UCDDB Data-Governance Warning (`WARNING — ACTION REQUIRED`)

- **File:** `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv`
- **Exists:** `true` | **Tracked:** `false` (`??`) | **Ignored by `.gitignore`:** **`false` (NOT IGNORED)**
- **Size:** `11,992,134` bytes (`~11.44 MiB`)
- **SHA-256:** `3871a1884a8481cc1b26a1b4a3288bd6e174544a02737a4d4e918f874d57bee8`
- **Header Columns Inspected (No Row Values Printed):** `subject_id,window_index,start_sec,end_sec,stage_cat,is_full_sleep,is_full_s34,obstructive_sleep_ov,all_ah_sleep_ov,central_mixed_sleep_ov,pb_total_ov,possible_total_ov,target_a_obstr,target_b_all_ah,target_c_obstr_no_pb_poss,target_c_all_ah_no_pb_poss,target_d_central_mixed,sqe_overall,sqe_gate,sqe_eligible,sqe_reasons,spo2_win_valid,hr_win_valid,w_spo2_mean,w_hr_mean,w_hr_std,model_prob_raw,model_pred_050`
- **Governance Flag:** Contains `subject_id` and derived per-window physiological/annotation metrics from PhysioNet UCDDB. Because both GitHub repositories are **Public**, **do NOT commit or push this `11.44 MiB` CSV** until PhysioNet data-use/redistribution terms are reviewed (recommended: move or ignore via `.gitignore` and keep only aggregate JSON summaries in Git).

---

## 9. Git Author Attribution Findings (`WARNING`)

- **Repository-Local & Global Config:** Both `local` (inherits `global`) currently resolve to `user.name = LEARN`, `user.email = le***0@gmail.com` (masked).
- **Historical Commits:** All `19` commits from Stage 1–4 (`a4e6e0ec`..`63c0b30c`) carry `LEARN <le***0@gmail.com>`. Earlier base commits carry `Aritra Das <ar***7@gmail.com>` (`2`) and `Diya019 <di***7@gmail.com>` (`1`).
- **Impact on Future Commits:** If uncommitted Phase 4.2B–4.6 work is committed today without changing `git config`, those commits will also be attributed to `LEARN <le***0@gmail.com>`, NOT Debjit Ghosh (`lordsins000`), unless `le***0@gmail.com` is linked to `lordsins000` or `git config user.name` / `user.email` is updated to Debjit's verified `lordsins000` GitHub email first.

---

## 10. Migration Options Comparison

| Criterion | Option A: Rename `lordsins000/SomniSense` | Option B: Create New Standalone `lordsins000/SomniSense-Minor-Project-Final` & Push History | Option C: Transfer `AritraDas2003/SomniSense` to `lordsins000` |
|---|---|---|---|
| **Permission Status** | **PASS** (`ADMIN` on `lordsins000`) | **PASS** (`lordsins000` account owns new repo) | **BLOCKED** (`WRITE` only; requires `AritraDas2003`) |
| **Fork Dependency** | Remains `isFork: true` under `AritraDas2003/SomniSense` unless detached via GitHub Support | **Standalone (`isFork: false`)** — true independent authoritative repo | Standalone, but removes Aritra's copy unless he re-forks |
| **History Preservation** | Preserves `main` (`47ee5a7`) + `stage1..4` (`63c0b30c`) | Preserves **full history** (`b81fd50`..`63c0b30c`, `stage1..4`, plus new Phase 4.2B–4.6 commits) | Preserves Aritra's `fab7d3d` & `015e9de` |
| **Teammate Disruption** | Low for `personal`, updates `origin` for team | Zero impact on `AritraDas2003/SomniSense` & `lordsins000/SomniSense` | High (breaks Aritra's ownership expectation) |
| **Risk** | Fork coupling if upstream deleted/altered | Minimal (two clean backups remain intact) | **High / Contradicts Goal** |

---

## 11. Recommended Migration Strategy

**Recommended Strategy:** **Option B — Create a clean standalone (`isFork: false`) repository `lordsins000/SomniSense-Minor-Project-Final`, push full preserved Git history (`stage1`–`stage4` + `main`), commit local Phase 4.2B–4.6 work with verified `lordsins000` attribution, and keep `AritraDas2003/SomniSense` intact as secondary `team` remote.**

*(Alternative if preserving `lordsins000/SomniSense` repo URL redirects/stars is preferred and the `"forked from"` label is acceptable or detached via GitHub Support: **Option A**.)*

---

## 12. Exact Prerequisites & Outstanding Decisions

1. **Decision — Option B vs Option A:** Confirm creating standalone `lordsins000/SomniSense-Minor-Project-Final` (recommended to avoid GitHub fork coupling) vs renaming `lordsins000/SomniSense`.
2. **Decision — Public vs Private Visibility:** Decide whether `SomniSense-Minor-Project-Final` should be Public or Private (especially before pushing any research evidence).
3. **Action — UCDDB CSV Handling:** Exclude `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` (`11.44 MiB`, `subject_id` column) via `.gitignore` or relocation before staging `docs/qa/evidence/`.
4. **Action — Verify `Anurag Roy` Commit `fab7d3d`:** Run read-only `git fetch origin` (once authorized) to inspect whether `fab7d3d` on `AritraDas2003/SomniSense` `main` contains anything needed in the primary repo.
5. **Action — Git Identity:** Verify Debjit's exact `lordsins000` email in GitHub -> Settings -> Emails and set `git config user.name "Debjit Ghosh"` + `git config user.email "<verified>"`.

---

## 13. Detailed Migration Sequence (For Later Approved Execution Only)

1. **Safety Snapshot:** Keep verified DB backup (`backups/somnisense_db_20261130_160809.dump`) untouched.
2. **Inspect `origin/main` (`fab7d3d`):** Run `git fetch origin` and `git show --stat origin/main` to check Anurag Roy's commit.
3. **Quarantine UCDDB CSV:** Ignore or relocate `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` before staging.
4. **Configure Author Identity:** Set `user.name "Debjit Ghosh"` and verified `lordsins000` email locally (`--local`).
5. **Stage & Commit Local Phase 4.2B–4.6 Work:** Execute the logical 6-commit grouping in [`RECOMMENDED_GIT_INTEGRATION_PLAN.md`](RECOMMENDED_GIT_INTEGRATION_PLAN.md) onto `stage4/continuous-monitoring-simulator` (with `.env.docker` and `backups/` verified excluded).
6. **Provision Primary GitHub Repo (Option B):** Create `lordsins000/SomniSense-Minor-Project-Final` with description `"AI-Assisted Sleep Apnea Monitoring & Guidance System | MCA Minor Project"`.
7. **Rewire Local Remotes:** Rename `origin` -> `team` (`AritraDas2003/SomniSense.git`) and set new `origin` -> `https://github.com/lordsins000/SomniSense-Minor-Project-Final.git`.
8. **Push History & Set `main`:** Push `stage1..stage4`, merge/fast-forward `stage4/continuous-monitoring-simulator` -> `main` cleanly, and push `main` to `origin` so GitHub defaults to the integrated release candidate and attributes Debjit's commits cleanly.
9. **Sync Secondary Reference:** Coordinate PR/push to `team` (`AritraDas2003/SomniSense`) as agreed with Aritra Das.

---

## 14. Explicit List of Operations NOT Performed

Per strict read-only safety instructions, **none** of the following were executed:
- `git add`, `git commit`, `git push`, `git pull`, `git fetch`, `git merge`, `git rebase`, `git reset`, `git checkout`, `git switch`, `git stash`, `git clean`, `git cherry-pick`
- Branch or tag creation/deletion
- `.git/config`, `user.name`, `user.email`, or remote URL edits
- GitHub repository creation, renaming, transfer, or deletion
- Modifications to `.env.docker`, PostgreSQL, `SomniSense` prototype, Model C, SQE, or application source files
