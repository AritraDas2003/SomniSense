# SOMNISENSE — GitHub Contributor Attribution Root-Cause Audit

**Audit Date:** 2026-11-30  
**Target GitHub Account (Project Lead):** `lordsins000` (Debjit Ghosh)  
**Canonical Team Remote (`origin`):** `https://github.com/AritraDas2003/SomniSense.git`  
**Personal Remote (`personal`):** `https://github.com/lordsins000/SomniSense.git`  
**Execution Mode:** Read-Only Config & Commit History Inspection (no config or history modified)

---

## 1. Root-Cause Findings (Verified Evidence)

All **four** contributing factors below were directly confirmed in [`git_repository_audit.json`](../evidence/phase4_6/git_repository_audit.json) and `git ls-remote`:

1. **Primary Root Cause #1 — Active Local Work Is Still Uncommitted:**
   Phase 3A–4.6 contributions (`85+` `git status --short` entries / `305+` files covering SQE `1.0.1`, backfill hardening, frontend integration, Docker Compose, backups, and QA) reside strictly in the local working tree above `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` and have **not yet been committed or pushed**.
2. **Primary Root Cause #2 — Git Author Identity Mismatch (`LEARN`):**
   Checking `C:/Users/LORD/.gitconfig` (`user.name` and masked `user.email`) reveals all **`19`** historical Stage 1–4 commits (`a4e6e0ec` through `63c0b30c`, touching `ai-service`, `simulator-worker`, `backend`, `frontend`, `scripts`, `docs`) were authored under:
   - `user.name = LEARN`
   - `user.email = le***0@gmail.com` *(masked local Gmail address, NOT `Debjit Ghosh` and likely NOT verified/linked to GitHub account `lordsins000`!)*
   Meanwhile, in sibling research workspace `SomniSense`, all commits were authored under `Debjit Ghosh`.
3. **Primary Root Cause #3 — Non-Default Branches Excluded From GitHub Contributors Graph:**
   GitHub's **Contributors** insights graph counts commits reachable on the repository's **default branch (`main`)** only. On `origin` (`AritraDas2003/SomniSense`), `origin/HEAD -> origin/main` sits at `fab7d3d` (locally cached `47ee5a7`), whereas ALL `19` commits on `stage1/frontend-spring-boot-integration`, `stage2/prediction-persistence`, `stage3/fastapi-model-c-integration`, and `stage4/continuous-monitoring-simulator` live exclusively on non-default feature branches!
4. **Clarification on README Credits:**
   GitHub's automatic Contributors widget parses Git commit author metadata (`Name <email>`) linked to GitHub user accounts on the default branch — adding names in `README.md` credits the academic team properly in documentation but **does not** alter GitHub's automated Contributors API graph.

---

## 2. Observed Commit Breakdown Across Current Git History

| Commit Author Identity Observed | Commits (`--all`) | Branches Present On | Domains Touched |
|---|---:|---|---|
| `LEARN <le***0@gmail.com>` | `19` | `stage1/*` -> `stage4/*` | `docs`, `scripts`, `backend`, `ai-service`, `simulator-worker`, `frontend`, `.gitignore` |
| `Aritra Das <ar***7@gmail.com>` | `2` (+ `015e9de` on remote) | `main`, `feature/live-monitoring-ui` | `backend` initial domain/auth APIs, `frontend` initial setup & live monitoring workspace |
| `Diya019 <di***7@gmail.com>` | `1` | Ancestor of `main` (`65b0e87d`) | `frontend` patient registration/details/listing, `README.md`, `.gitignore` |

*(No historical `Co-authored-by` trailers exist or should be fabricated.)*

---

## 3. Safe Remediation Steps (Require Explicit Project-Owner Verification & Execution)

> [!IMPORTANT]
> No Git configuration or commit history was modified automatically during this audit.

### A. For Future Commits (Local Uncommitted Phase 4.2B–4.6 Work)
1. Log into GitHub (`lordsins000`) -> **Settings -> Emails**, copy your verified primary email or GitHub `users.noreply.github.com` commit email address.
2. Once verified, configure your repository-local (or global) Git identity cleanly before committing:
   ```powershell
   git config user.name "Debjit Ghosh"
   git config user.email "<verified-lordsins000-email>"
   ```
3. Commit and push the Phase 4.2B–4.6 work via PR into the repository's default branch (`main`) after team coordination (`RECOMMENDED_GIT_INTEGRATION_PLAN.md`). All new commits will appear immediately under `lordsins000` once merged to default branch!

### B. For Existing 19 Historical `LEARN` Commits (Non-Rewriting Approach)
Do **not** rewrite shared commit history (`rebase`/`filter-repo`) or overwrite another person's commits. Instead, if `le***0@gmail.com` is your own workstation address used when authoring those `19` Stage 1–4 commits, simply **add and verify `le***0@gmail.com` as a secondary email in `lordsins000` -> GitHub Settings -> Emails**. GitHub automatically retroactively links those `19` existing commits to `lordsins000` as soon as `stage4` changes reach the default branch (`main`) — with zero history rewrite!
