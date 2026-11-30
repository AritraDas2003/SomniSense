# SOMNISENSE — Team Responsibility & Contribution Matrix

**Project:** SOMNISENSE (`SOMNISENSE-MCA-RC1`)  
**Policy Rule:** Broad team roles below reflect the officially confirmed five-member team structure. Only contributions directly verified in Git commit history or existing project evidence are listed as completed individual work; unverified module-level ownership is explicitly marked pending documentation rather than assumed.

---

## 1. Confirmed Project Team & Contribution Summary (Workstream M)

| Team Member | Verified GitHub / Identity | Confirmed Project Role | Verified Contributions & Record Status |
|---|---|---|---|
| **Debjit Ghosh** | `lordsins000` *(Primary Repository Owner; Stage 1–4 commits on `SomniSense_Team` carry local `LEARN <le***0@gmail.com>` while Phase 4.2B–4.6 commits identify `Debjit Ghosh` — see Attribution Audit)* | **Project Lead, Machine Learning (ML), AI Model Development, API Integration & Technical Coordination** | Project leadership & technical coordination; Model C `v1.0.0` architecture & frozen pipeline; SHHS preprocessing & 16-predictor feature engineering; FastAPI AI sidecar integration; Sensor Quality Engine (`v1.0.1`) integration; Stage 1–4 full-stack integration, Dockerisation, and system-wide QA validation |
| **Aritra Das** | `AritraDas2003` (`47ee5a7`, `b81fd50`, remote `015e9de`; *Secondary Team Repository Owner*) | **Backend Developer** | Initial Spring Boot architecture (auth, CSRF, RBAC, users, patients, devices, assignments, sessions, readings); initial frontend setup; live patient monitoring workspace module (`feature/live-monitoring-ui`, selectively integrated in Phase 4.2B) |
| **Anurag Roy** | `fab7d3d` *(verified commit on team `main`)* | **Database Developer** | Verified commit (`fab7d3d`) on team `main`. Role confirmed; detailed module-level contribution record pending documentation. |
| **Diya Laha** | *(GitHub handle mapping pending verification)* | **Frontend Developer** | Role confirmed; detailed module-level contribution record pending documentation. |
| **Koninika Biswas** | *(GitHub handle mapping pending verification)* | **Frontend Developer** | Role confirmed; detailed module-level contribution record pending documentation. |

> **GitHub Contributors Graph & Historical Handle Attribution Notice:** GitHub's automated **Contributors** widget displays commit authors merged onto a repository's default branch (`main`). Historical commit `65b0e87` carries GitHub handle `Diya019` (patient registration, directory listing, and patient details components); that handle is **not** mapped to Diya Laha unless verified by the project lead, and historical Git authorship is preserved unchanged. Listing team members in this matrix documents confirmed academic role assignments transparently and **never implies authored Git commits** where Git history shows another author. See [`GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md`](../qa/phase4_6/GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md).

---

## 2. Five-Role Operational Ownership & Viva Responsibility Matrix (Workstream D)

### Role 1 — Project Leadership, AI/ML and API Integration (`Debjit Ghosh`)
- **Primary Focus & Relevant Modules:** [`ai-service/`](../../ai-service), [`ai-service/artifacts/model_c/`](../../ai-service/artifacts/model_c), [`scripts/qa/phase3d/`](../../scripts/qa/phase3d), [`scripts/qa/phase3e/`](../../scripts/qa/phase3e), cross-service API integration & system coordination.
- **Technical Knowledge Expected:** Full end-to-end integration across all 5 containers (`Nginx/React` -> `Spring Boot` -> `PG19`, `AI`, `Simulator`); SHHS training methodology, `16` features, `360s` causal grid, threshold `0.50`, uncalibrated scores (`ECE=8.03%`), SQE `1.0.1`/`1.0.0`, and external validation gaps (UCDDB/MESA).
- **Proposed Demo & Viva Ownership:** Project introduction, problem statement, AI/ML methodology, model and API integration, results and limitations.
- **Cross-Role Dependencies:** Relies on Backend scheduler (`SlidingWindowScheduler`), `V8` prediction schema, and Simulator `1 Hz` telemetry timing.

### Role 2 — Backend and REST API Development (`Aritra Das`)
- **Primary Focus & Relevant Modules:** [`backend/src/main/java/com/somnisense/backend/`](../../backend/src/main/java/com/somnisense/backend), `auth/`, `security/`, `user/`, `patient/`, `device/`, `assignment/`, `session/`, `ingestion/`, `prediction/`, `ai/`.
- **Technical Knowledge Expected:** Cookie + `X-XSRF-TOKEN` (`SameSite=Lax`), `ADMIN`/`OPERATOR` `@PreAuthorize`, `ActiveUserCheckFilter`, partial-batch ingestion (`IngestReadingsRequest`), `InferenceJobService` retry/backoff, and `ApiError` handling.
- **Proposed Demo & Viva Ownership:** Backend architecture, Spring Boot services, authentication (`401`/`403`/`ADMIN` vs `OPERATOR`), and REST APIs.
- **Cross-Role Dependencies:** Coordinates REST DTO contracts with Frontend components, schema constraints with PostgreSQL Flyway migrations, and `/internal/ai/*` calls with AI/Simulator services.

### Role 3 — Database Design, Persistence and Schema Management (`Anurag Roy`)
- **Primary Focus & Relevant Modules:** [`backend/src/main/resources/db/migration/`](../../backend/src/main/resources/db/migration) (`V1`–`V8`), PostgreSQL `19` persistence volume (`somnisense_postgres_data`), JPA entity/schema alignment (`ddl-auto=validate`), [`scripts/docker/backup.ps1`](../../scripts/docker/backup.ps1) & [`DATABASE_BACKUP_AND_RESTORE.md`](../deployment/DATABASE_BACKUP_AND_RESTORE.md).
- **Technical Knowledge Expected:** Flyway `V1`–`V8` (`clean-disabled=true`), PG 19 `/var/lib/postgresql` mount rule, active uniqueness constraints (`V2`, `V3`), sensor/prediction indexes (`V4`, `V5`), `V6`–`V8` job/late-data/SQE metadata persistence, and `pg_dump -Fc` backup verification.
- **Proposed Demo & Viva Ownership:** Database design, PostgreSQL, persistence and schema management. *(Role confirmed; detailed module-level contribution record pending documentation.)*
- **Cross-Role Dependencies:** Coordinates JPA schema validation with Backend entities and `V8` quality metadata columns with AI/SQE outputs.

### Role 4 — Frontend Application Development (`Diya Laha`)
- **Primary Focus & Relevant Areas:** [`frontend/src/`](../../frontend/src) — frontend application structure, protected routing, user interface workflows, and patient-facing application views (`/login`, `/dashboard`, `/patients`, `/patients/new`, `/devices`).
- **Technical Knowledge Expected:** React 19 routing and protected session guards, authentication/CSRF cookie flow (`httpClient.js`), patient and device onboarding workflows, and non-diagnostic academic prototype disclosures.
- **Proposed Demo & Viva Ownership:** Frontend architecture, user interface and patient-facing workflows.
- **Module-Ownership Note:** Role confirmed; detailed module-level contribution record pending documentation. Precise module ownership between the two frontend roles remains to be confirmed by the project lead and the respective members.

### Role 5 — Frontend Interface Development and Integration (`Koninika Biswas`)
- **Primary Focus & Relevant Areas:** [`frontend/src/`](../../frontend/src) — monitoring interface components, time-series visualisation, live UI state integration, and theme/responsive presentation (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`).
- **Technical Knowledge Expected:** Live `2s` incremental polling (`180s` backfill overlap) + post-end poll stop, Recharts null-gap handling (`connectNulls={false}`), `TRUSTWORTHY`/`REJECTED` SQE UI banners, sub-threshold score formatting guard, light/dark CSS themes, and `1440×900`/`820×1180`/`390×844` responsiveness.
- **Proposed Demo & Viva Ownership:** Frontend components, monitoring interface, visualisation and UI integration.
- **Module-Ownership Note:** Role confirmed; detailed module-level contribution record pending documentation. Precise module ownership between the two frontend roles remains to be confirmed by the project lead and the respective members.

### Cross-Functional Dependencies & Shared Testing Responsibilities
- **Container & Runtime Operations (`compose.yaml`):** All five members must be able to launch, inspect, and verify the five-service Docker Compose stack (`.\scripts\docker\setup.ps1`, `start.ps1`, `status.ps1`, `health-check.ps1`, `doctor.ps1`) via `http://127.0.0.1:8088`.
- **Shared End-to-End Verification:**
  - *Backend <-> Database:* Schema validation (`ddl-auto=validate`) and Flyway `V1`–`V8` integrity across isolated PostgreSQL test runs.
  - *Backend <-> AI / Simulator:* `1 Hz` authenticated ingestion, `SlidingWindowScheduler` `60s`/`360s` window alignment, and `phase3b_sqe:1.0.1` metadata persistence.
  - *Frontend <-> Backend:* `X-XSRF-TOKEN` session handling, `2s` incremental polling, non-diagnostic disclaimers, and Chromium responsive checks.
- **Shared QA Responsibility:** Each member completes independent workstation setup and Exercises 1–10 in [`TEAM_SYSTEM_PRACTICAL_EXERCISES.md`](TEAM_SYSTEM_PRACTICAL_EXERCISES.md) prior to final academic demonstration.

---

## 3. Team Member Contribution Verification Sign-Off (Complete After Review)

| Role Track | Confirmed Member Name | GitHub Handle | Onboarding & Verification Status | Exercises 1–10 Done (`Y/N`) | Sign-Off Date |
|---|---|---|---|---|---|
| 1. Project Leadership, AI/ML & API Integration | Debjit Ghosh | `lordsins000` | **Workstation 1 verified** *(module lead / integration QA)* | `Y` (Workstation 1 QA) | 2026-11-30 |
| 2. Backend & REST API Development | Aritra Das | `AritraDas2003` | **Pending independent verification** | `PENDING` | — |
| 3. Database Design, Persistence & Schema Management | Anurag Roy | *(Pending Verification)* | **Pending independent verification** | `PENDING` | — |
| 4. Frontend Application Development | Diya Laha | *(Pending Verification)* | **Pending independent verification** | `PENDING` | — |
| 5. Frontend Interface Development & Integration | Koninika Biswas | *(Pending Verification)* | **Pending independent verification** | `PENDING` | — |
