# SOMNISENSE Phase 4.6 — GitHub Presentation, Credits & Repository Naming Plan

**Audit Date:** 2026-11-30  
**Workstreams Covered:** Workstream L (Root `README.md`), Workstream M (Team Credits), Workstream O (Canonical Naming & Rename Plan), Workstream P (Presentation Review)  
**Publication Status:** **LOCALLY PREPARED — NOT YET COMMITTED OR PUBLISHED TO GITHUB**

---

## 1. Root `README.md` Presentation Review (Workstreams L & P)

Verified on disk at [`README.md`](../../../README.md):

| Check Item | Observed Result |
|---|---|
| GitHub Project Identity & Title | `# SOMNISENSE` / `AI-Assisted Sleep Apnea Monitoring & Guidance System` (`MCA Minor Project — Academic Research & Software Prototype`) |
| Authentic Technology Badges | `8` stack badges only (`React`, `Spring Boot`, `Java`, `PostgreSQL`, `FastAPI`, `Python`, `scikit-learn`, `Docker Compose`) — **`0` fake CI/Actions badges** |
| Sanitized Application Screenshots | `6 / 6` existing PNGs verified under [`docs/qa/evidence/phase4_5/screenshots/`](../evidence/phase4_5/screenshots) (Login, Dashboard, Patient AI Light/Dark, Tablet `820×1180`, Mobile `390×844`) |
| Mermaid Architecture & Data Flow | Separate `simulator-worker -> POST /api/v1/ingestion/readings -> backend` arrow rendered; 10-step E2E flow matches verified implementation |
| AI & SQE Disclosure | Documents `phase7_model_c:1.0.0`, `16` features, `0.50` threshold, `60s`/`10s`/`360s` windowing, `0.8500` AUROC / `0.8176` AUPRC, uncalibrated `ECE=8.03%`, pending MESA validation, and `phase3b_sqe:1.0.1` 4 overall statuses |
| Windows IPv6 / Installation Guidance | Recommends `http://127.0.0.1:8088`, `.\scripts\docker\start.ps1` / `-NoBuild`, health check & safe `stop.ps1`, excludes `.env.docker` |
| Link & Secret Verification | `111+` markdown & image links verified cleanly (`0` broken links), `0` leaked credentials |

---

## 2. Project Team Credits & Contributor Separation (Workstream M)

Documented consistently in [`README.md`](../../../README.md#project-team--contributors) and [`TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md`](../../team/TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md):

- **Debjit Ghosh** (`lordsins000`): **Project Lead & AI/ML Lead** (verified across Model C/SQE/integration & sibling `SomniSense` repo).
- **Aritra Das** (`AritraDas2003`): Backend foundation, initial frontend setup, and `feature/live-monitoring-ui` monitoring module (`47ee5a7`, `b81fd50`, `015e9de`).
- **Diya019** (`Diya019`): Frontend patient registration, directory listing, and patient details (`65b0e87`).
- **Members 4 & 5:** Track role assignments documented (`Simulator & Ingestion`, `Database, QA & DevOps`); member names and sign-offs honestly left `[Pending Confirmation]` rather than invented.
- Explicit disclosure separates documented project team credits from GitHub's commit-based Contributors graph.

---

## 3. Canonical Repository Identification & Safe Rename Plan (Workstream O)

### Remote Ownership Analysis
| Git Remote | URL | Current Owner / Role |
|---|---|---|
| `origin` | `https://github.com/AritraDas2003/SomniSense.git` | **`AritraDas2003` (`Aritra Das`) — Canonical Shared Team Repository** *(contains `main` `fab7d3d`, `feature/live-monitoring-ui` `015e9de`, and `stage1`–`stage4`)* |
| `personal` | `https://github.com/lordsins000/SomniSense.git` | **`lordsins000` (`Debjit Ghosh`) — Personal Mirror / Reference Remote** *(mirror of `stage1..4` and old `main` `47ee5a7`)* |

> [!CAUTION]
> **Permission Boundary:** Do **not** rename `lordsins000/SomniSense` instead of the team repository unless the team decides to promote a mirror. Admin permission on `origin` (`AritraDas2003/SomniSense`) rests with owner **`AritraDas2003`** (or an explicit repo Admin collaborator).

### Target Identity Specification (Requires Owner Execution / Approval)
- **Old Canonical Repository:** `AritraDas2003/SomniSense`
- **Proposed New Name:** `AritraDas2003/SomniSense-Minor-Project-Final`
- **Proposed Description:** `AI-Assisted Sleep Apnea Monitoring & Guidance System | MCA Minor Project`

### Exact Execution Steps Once Approved
1. **Who Executes:** Repository owner **`AritraDas2003`** (with GitHub repository **Admin** permission).
2. **GitHub Web Settings Procedure:** Open `https://github.com/AritraDas2003/SomniSense` -> **Settings** -> **General** -> **Repository name** -> enter `SomniSense-Minor-Project-Final` -> click **Rename** -> update **About / Description** text cleanly.
3. **Update Local Remotes Across All 5 Teammate Machines (Do NOT Recreate Repo):**
   ```powershell
   git remote set-url origin https://github.com/AritraDas2003/SomniSense-Minor-Project-Final.git
   git remote -v
   ```
   *(If `lordsins000/SomniSense` stays as a fork/personal backup, keep `personal` pointing at `lordsins000/SomniSense.git` or sync intentionally — never transfer ownership casually.)*
4. **Teammate Pull / Clone Implications:** GitHub creates automatic HTTP/Git redirects from old repo URL temporarily, but every teammate should run `git remote set-url origin ...` before subsequent `git pull` / `git fetch`.
5. **External Documentation Link Updates:** Update historical clone URL references inside [`PERMANENT_WORKSPACE_MIGRATION_REPORT.md`](../../integration/PERMANENT_WORKSPACE_MIGRATION_REPORT.md) and [`STAGE1_FRONTEND_BACKEND_INTEGRATION_REPORT.md`](../../integration/STAGE1_FRONTEND_BACKEND_INTEGRATION_REPORT.md) (or add an editorial rename note preserving historical traceability) once the canonical rename is confirmed live.
