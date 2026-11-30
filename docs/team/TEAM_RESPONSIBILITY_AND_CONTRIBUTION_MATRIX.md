# SOMNISENSE — Team Responsibility & Contribution Matrix

**Project:** SOMNISENSE (`SOMNISENSE-MCA-RC1`)  
**Policy Rule:** Only contributions directly verified in Git commit logs or project records are attributed to named individuals below. Unverified names and unassigned seats remain `[Pending Team Confirmation]` until explicitly confirmed by the five-member team.

---

## 1. Verified Project Team & Contribution Summary (Workstream M)

| Team Member | Verified GitHub / Identity | Primary Project Role | Verified Evidence-Backed Contributions |
|---|---|---|---|
| **Debjit Ghosh** | `lordsins000` *(Git commits in sibling `SomniSense` research repo; Stage 1–4 commits on `SomniSense_Team` carry local `LEARN <le***0@gmail.com>` — see Attribution Audit)* | **Project Lead & AI/ML Lead** | Project leadership & technical coordination; Model C `v1.0.0` architecture & frozen pipeline; SHHS preprocessing & 16-predictor feature engineering; FastAPI AI sidecar integration; Sensor Quality Engine (`v1.0.1`) integration; Stage 1–4 full-stack integration, Dockerisation, and system-wide QA validation |
| **Aritra Das** | `AritraDas2003` (`47ee5a7`, `b81fd50`, remote `015e9de`) | **Backend & Full-Stack UI Developer** | Initial Spring Boot architecture (auth, CSRF, RBAC, users, patients, devices, assignments, sessions, readings); initial frontend setup; live patient monitoring workspace module (`feature/live-monitoring-ui`, selectively integrated in Phase 4.2B) |
| **Diya019** | `Diya019` (`65b0e87`) | **Frontend Developer** | Patient registration (`/patients/new`), patient directory (`/patients`), patient details view, and frontend structure commits |
| **Team Member 4** | *[Pending Confirmation]* | **Simulator & Ingestion Track (Assigned Role Slot)** | *(Pending verified name & contribution sign-off from team)* |
| **Team Member 5** | *[Pending Confirmation]* | **Database, QA & DevOps Track (Assigned Role Slot)** | *(Pending verified name & contribution sign-off from team)* |

> **GitHub Contributors Graph vs Project Credit Notice:** GitHub's automated **Contributors** widget displays commit authors merged onto the repository's default branch (`main`). Listing team members in this matrix or root `README.md` documents academic project ownership transparently and **never implies authored Git commits** where Git history shows another author or pending sync. See [`GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md`](../qa/phase4_6/GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md).

---

## 2. Five-Role Operational Ownership & Viva Responsibility Matrix (Workstream D)

### Role 1 — Project Lead & AI / ML Lead (`Debjit Ghosh`)
- **Directories / Modules:** [`ai-service/`](../../ai-service), [`ai-service/artifacts/model_c/`](../../ai-service/artifacts/model_c), [`scripts/qa/phase3d/`](../../scripts/qa/phase3d), [`scripts/qa/phase3e/`](../../scripts/qa/phase3e), end-to-end integration docs.
- **Technical Knowledge Expected:** Full end-to-end integration across all 5 containers (`Nginx/React` -> `Spring Boot` -> `PG19`, `AI`, `Simulator`); SHHS training methodology, `16` features, `360s` causal grid, threshold `0.50`, uncalibrated scores (`ECE=8.03%`), SQE `1.0.1`/`1.0.0`, and external validation gaps (UCDDB/MESA).
- **Demo & Viva Ownership:** Leads technical defense, `AI Analysis` tab, SQE safeguards, persistence proof, and cross-module architecture questions.
- **Dependencies:** Relies on Backend scheduler (`SlidingWindowScheduler`), `V8` prediction schema, and Simulator `1 Hz` telemetry timing.

### Role 2 — Backend & API Engineer
- **Directories / Modules:** [`backend/src/main/java/com/somnisense/backend/`](../../backend/src/main/java/com/somnisense/backend), `auth/`, `security/`, `user/`, `patient/`, `device/`, `assignment/`, `session/`, `ingestion/`, `prediction/`, `ai/`.
- **Technical Knowledge Expected:** Cookie + `X-XSRF-TOKEN` (`SameSite=Lax`), `ADMIN`/`OPERATOR` `@PreAuthorize`, `ActiveUserCheckFilter`, partial-batch ingestion (`IngestReadingsRequest`), `InferenceJobService` retry/backoff, and `ApiError` handling.
- **Demo & Viva Ownership:** Security boundaries (`401`/`403`/`ADMIN` vs `OPERATOR`), Flyway entity validation, REST endpoints, and backend test isolation (`222/222`).
- **Beyond Assigned Component:** Must understand frontend `httpClient.js` CSRF retry handling and AI sidecar timeout/retry contracts.

### Role 3 — Frontend & UX Engineer
- **Directories / Modules:** [`frontend/src/`](../../frontend/src), `features/monitoring/`, `pages/`, `services/`, `lib/predictionDisplay.js`, `components/`.
- **Technical Knowledge Expected:** Protected routing, live `2s` incremental polling (`180s` backfill overlap) + post-end poll stop, Recharts null-gap handling (`connectNulls={false}`), `TRUSTWORTHY`/`REJECTED` SQE UI banners, sub-threshold score formatting guard, light/dark CSS themes, and `1440×900`/`820×1180`/`390×844` responsiveness.
- **Demo & Viva Ownership:** Live workspace walkthrough (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), sheets, theme toggle, responsive check.
- **Beyond Assigned Component:** Must explain non-diagnostic safeguards and why `SIMULATED` data is distinct from clinical output.

### Role 4 — Simulator & Data Ingestion Engineer
- **Directories / Modules:** [`simulator-worker/app/`](../../simulator-worker/app), `engine/core.py`, `engine/scenarios.py`, `engine/physiology.py`, `engine/degradation.py`, `worker_manager.py`, `SimulationLifecycleService.java`.
- **Technical Knowledge Expected:** S1–S3 physiological waveforms (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`), deterministic PRNG seeding, `workerGeneration` fencing (`409 STALE_WORKER_GENERATION`), lease expiry recovery, and `databaseAccess=false` architectural isolation.
- **Demo & Viva Ownership:** Simulator card operation, scenario waveform comparisons, quality presets, and ingestion retry protection.
- **Beyond Assigned Component:** Must explain SQE interaction when simulator injects noise/disconnects and how backend scheduler consumes arrived readings.

### Role 5 — Database, QA & DevOps Engineer
- **Directories / Modules:** [`compose.yaml`](../../compose.yaml), `*/Dockerfile`, `frontend/nginx.conf`, [`backend/src/main/resources/db/migration/`](../../backend/src/main/resources/db/migration), [`scripts/docker/`](../../scripts/docker), [`docs/deployment/`](../deployment), [`docs/qa/`](../qa).
- **Technical Knowledge Expected:** Flyway `V1`–`V8` (`clean-disabled=true`), PG 19 `/var/lib/postgresql` mount rule, Nginx `/internal/` block & `127.0.0.1:8088` binding, non-root `cap_drop: ALL`, `pg_dump -Fc` backups, isolated temporary restore validation, `doctor.ps1`, and Windows `127.0.0.1` IPv6 insight.
- **Demo & Viva Ownership:** `status.ps1`, `doctor.ps1`, persistence across `stop.ps1` -> `start.ps1 -NoBuild`, pre-demo safety backup, security/isolation verification.
- **Beyond Assigned Component:** Must know every service's readiness check (`/api/v1/health`, `/internal/ai/ready`, `/internal/sim/ready`, `/healthz`).

---

## 3. Team Member Contribution Verification Sign-Off (Complete After Review)

| Role Track | Confirmed Member Name | GitHub Handle | Verified Modules Confirmed (`Y/N`) | Exercises 1–10 Done (`Y/N`) | Sign-Off Date |
|---|---|---|---|---|---|
| 1. Project Lead & AI/ML | Debjit Ghosh | `lordsins000` | `Y` (Lead / Integration) | `Y` (Workstation 1 QA) | 2026-11-30 |
| 2. Backend / API / Monitoring | Aritra Das | `AritraDas2003` | `PENDING` | `PENDING` | — |
| 3. Frontend & UX | Diya019 | `Diya019` | `PENDING` | `PENDING` | — |
| 4. Simulator & Ingestion | *[Pending Name]* | *[Pending Handle]* | `PENDING` | `PENDING` | — |
| 5. Database, QA & DevOps | *[Pending Name]* | *[Pending Handle]* | `PENDING` | `PENDING` | — |
