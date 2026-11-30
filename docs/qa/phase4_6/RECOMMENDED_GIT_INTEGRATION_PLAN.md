# SOMNISENSE — Recommended Controlled Git Integration Plan

**Target Branch:** `stage4/continuous-monitoring-simulator`  
**Current Local `HEAD`:** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`  
**Canonical Team Remote (`origin`):** `https://github.com/AritraDas2003/SomniSense.git`  
**Personal Remote (`personal`):** `https://github.com/lordsins000/SomniSense.git`  
**Status:** **PROPOSED PLAN — NO GIT WRITE COMMANDS EXECUTED YET** (awaits explicit Project Owner approval)

---

## 1. Pre-Commit Verification & Branch Strategy Recommendation

Before executing any `git add` / `git commit` / `git push`:
1. **Verify Git Commit Identity First (Workstream N):** Confirm local or global `git config user.name` and `user.email` match **Debjit Ghosh** (`lordsins000`) verified GitHub email rather than `LEARN <le***0@gmail.com>`.
2. **Safety Preflight:**
   ```powershell
   git check-ignore -v .env.docker backups\somnisense_db_20261130_160809.dump frontend\dist backend\target datasets
   ```
   Every item above MUST show an active `.gitignore` rule.
3. **Branch Choice Assessment:**
   - **Recommended:** Commit cleanly onto `stage4/continuous-monitoring-simulator` (or create a release branch `release/phase4-final-rc1` off `stage4/continuous-monitoring-simulator` so `stage4` remains clean during review), **then open a Pull Request into `origin/main` (`fab7d3d`)** after running `git fetch origin` cleanly to inspect remote `main` divergence (`fab7d3d` vs `47ee5a7`) and `feature/live-monitoring-ui` (`015e9de` already selectively integrated cleanly into `frontend/`). Never force-push (`git push --force`) shared team branches.

---

## 2. Recommended 6-Commit Logical Sequence

| # | Commit Scope & Paths | Suggested Conventional Commit Message | Rationale / Dependencies |
|---|---|---|---|
| **1** | `.gitignore`, `backend/**` (`V7`–`V8`, SQE DTOs, backfill, tests), `ai-service/app/**`, `ai-service/tests/**`, `scripts/qa/phase3d/**`, `scripts/qa/phase3e/**`, `scripts/qa/phase4_1/**` | `feat(core): harden SQE v1.0.1, backfill eligibility, and Phase 3A-4.1 backend/AI contracts` | `.gitignore` updated first so backup/build rules apply early; backend & AI contract changes share `V8` + SQE schemas together |
| **2** | `frontend/**` (excluding `Dockerfile`/`.dockerignore` or include `nginx.conf` separately in Commit 3) | `feat(frontend): integrate live monitoring workspace with Phase 3C SQE and theme support` | Selective integration of `015e9de` + `predictionDisplay.js` + Vitest 15/15; depends on Commit 1 SQE fields |
| **3** | `compose.yaml`, `.env.docker.example`, `*/Dockerfile`, `*/.dockerignore`, `frontend/nginx.conf`, `scripts/docker/*` | `build(docker): containerize five-service stack with PG19 mount fix, backups, and doctor scripts` | Packages Commits 1–2 cleanly; pins PG19 `/var/lib/postgresql` mount and operational scripts |
| **4** | `README.md`, `docs/SYSTEM_STATUS_AND_SETUP.md`, `docs/deployment/*`, `docs/team/*` | `docs(onboarding): add root README, team handover, familiarisation, and operational runbooks` | Human-facing docs referencing Commits 1–3 script paths and verified metrics |
| **5** | `docs/qa/*.md`, `docs/qa/phase4*/*.md` | `docs(qa): record Phase 3 through Phase 4.6 audit reports and SOMNISENSE-MCA-RC1 manifest` | Audit reports documenting verified tests and release candidate evidence |
| **6** | `docs/qa/evidence/**` *(review `phase3d/ucddb_window_level_audit.csv` `11.4 MiB` inclusion vs slimming/Git-LFS decision before staging)* | `test(evidence): add sanitized Phase 2E-4.6 verification artifacts and browser screenshots` | Keeps large binary screenshots & JSON evidence cleanly separated in history |

---

## 3. Excluded Local-Only Items (Verify Before Every `git add`)

Never stage or commit:
- `.env.docker` (local passwords & API keys)
- `backups/` (`*.dump`, `*.sql.gz`)
- `datasets/` (external/pilot data)
- `frontend/node_modules/`, `frontend/dist/`, `backend/target/`, `.pytest_cache/`, `__pycache__/`, `.vscode/`

---

## 4. Safe Push, PR & Five-Member Teammate Sync Sequence

Once Project Owner explicitly approves and commits 1–6 pass `git diff --cached` review:
1. Run `git fetch origin` cleanly to refresh stale remote tracking refs (`origin/main` at `fab7d3d`).
2. Push branch cleanly (`git push -u origin stage4/continuous-monitoring-simulator`, and optionally mirror to `personal`).
3. Reconcile / open PR against `origin/main` so GitHub Contributors & default branch reflect the integrated codebase.
4. Teammates pull branch (`git pull`), generate their own `.env.docker` via `.\scripts\docker\setup.ps1`, run `.\scripts\docker\start.ps1`, and verify via [`TEAM_HANDOVER_GUIDE.md`](../../team/TEAM_HANDOVER_GUIDE.md).

**Rollback Safety:** Until pushed, local commits can be unstacked cleanly via `git reset --soft <base>` without losing files; once pushed cleanly without `--force`, any bad commit is reversed safely using `git revert <sha>`.
