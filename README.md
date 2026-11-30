<div align="center">

# SOMNISENSE
### AI-Assisted Sleep Apnea Monitoring & Guidance System

*MCA Minor Project — Academic Research & Pre-Clinical Software Prototype*

![React](https://img.shields.io/badge/React-19.3-149ECA?style=flat-square&logo=react&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring_Boot-4.2.0-6DB33F?style=flat-square&logo=springboot&logoColor=white)
![Java](https://img.shields.io/badge/Java-21_Temurin-EA2D2E?style=flat-square&logo=openjdk&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19.0-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.163.1-009688?style=flat-square&logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square&logo=python&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-1.9.1-F7931E?style=flat-square&logo=scikitlearn&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker_Compose-5_Services-2496ED?style=flat-square&logo=docker&logoColor=white)

> **Non-Clinical Research Disclaimer:** SOMNISENSE is an academic software prototype operating on **synthetic telemetry and archived cohort models**. It is **not** a medical device and outputs uncalibrated screening scores rather than clinical diagnoses.

[Quick Start](#quick-start) · [Architecture](#system-architecture) · [AI & SQE](#ai-model-methodology--specifications) · [Verification](#testing--verification) · [Team & Contributors](#project-team--contributors) · [Documentation](#detailed-documentation)

</div>

---

## 1. Introduction & Project Objective

**SOMNISENSE** is a full-stack, containerised continuous sleep-monitoring prototype built to explore reliable pulse-oximetry screening pipelines (`SpO₂` + heart rate) from ingestion through quality gating, machine-learning window inference, and operator visualisation.

- **Official Primary Repository (`origin`):** [`lordsins000/SomniSense-Minor-Project-Final`](https://github.com/lordsins000/SomniSense-Minor-Project-Final) — Maintained by Project Lead **Debjit Ghosh** as the authoritative release source of truth.
- **Secondary Team Collaboration Repository (`team`):** [`AritraDas2003/SomniSense`](https://github.com/AritraDas2003/SomniSense) — Preserved by **Aritra Das** as the active team development & historical collaboration reference repository.
- **Problem Statement:** Standard polysomnography (PSG) requires dedicated sleep laboratories, whereas consumer pulse-oximetry signals frequently suffer from motion artifacts, flatlines, partial dropouts, and domain shifts. Evaluating every incoming window uncritically produces unsafe false alarms.
- **Project Objective:** Deliver an auditable five-service architecture that cleanly separates authenticated ingestion, deterministic physiological simulation, immutable PostgreSQL time-series persistence, sliding-window ML inference (**Model C `v1.0.0`**), explicit signal-quality gating (**Sensor Quality Engine `v1.0.1`**), and responsive clinical-style telemetry visualisation.

---

## 2. Key Capabilities

- **End-to-End Dockerised Deployment:** One-command local startup across Windows (PowerShell / WSL2) and Linux/macOS (Bash) with zero host Java, Python, Node.js, or PostgreSQL installation needed.
- **Live Monitoring Workspace:** Multi-tab React 19 UI (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), synchronised Recharts gap-aware plots, 60-second highlighted prediction intervals, and light/dark themes.
- **Deterministic Physiological Simulator:** Generates seeded `1 Hz` `SpO₂` and heart-rate waveforms across four apnea/sleep scenarios with generation fencing (`workerGeneration`) and zero direct database access.
- **Quality-Gated ML Inference:** Evaluates `60`-second sliding windows (`10`-second stride inside a `360`-second causal buffer) through frozen Model C `phase7_model_c:1.0.0` only after `phase3b_sqe:1.0.1` confirms trustworthy signal quality.
- **Security & Schema Discipline:** HttpOnly session cookies, `X-XSRF-TOKEN` CSRF protection, `ADMIN`/`OPERATOR` RBAC, Nginx `/internal/` blocking, internal-only backend/DB/AI/simulator ports, and Flyway `V1`–`V8` (`clean-disabled=true`).

---

## 3. Application Preview

<p align="center">
  <img src="docs/qa/evidence/phase4_5/screenshots/03_patient_ai_light_desktop.png" alt="SOMNISENSE Patient Monitoring Workspace — AI Analysis Tab (Light Theme)" width="95%" />
</p>

| View | Preview | View | Preview |
|---|---|---|---|
| **Staff Login (`/login`)** | <img src="docs/qa/evidence/phase4_5/screenshots/01_login_desktop.png" alt="Staff Login" width="420"/> | **Monitoring Overview (`/dashboard`)** | <img src="docs/qa/evidence/phase4_5/screenshots/02_dashboard_desktop.png" alt="Dashboard Overview" width="420"/> |
| **AI Analysis (Dark Theme)** | <img src="docs/qa/evidence/phase4_5/screenshots/04_patient_ai_dark_desktop.png" alt="Dark Theme AI Analysis" width="420"/> | **Tablet (`820×1180`) & Mobile (`390×844`)** | <img src="docs/qa/evidence/phase4_5/screenshots/05_patient_overview_tablet.png" alt="Tablet Responsive View" width="210"/> <img src="docs/qa/evidence/phase4_5/screenshots/06_patient_overview_mobile.png" alt="Mobile Responsive View" width="135"/> |

*All screenshots above were captured directly during Phase 4.5 Docker verification on synthetic patient records (`0` secrets, `0` console/HTTP errors).*

---

## 4. System Architecture

Only the unprivileged Nginx container exposes a port on the workstation (`127.0.0.1:8088 -> 8080`). Backend, PostgreSQL 19, AI sidecar, and Simulator Worker remain isolated inside the private bridge network (`somnisense_somnisense-net`), with the simulator ingesting readings exclusively through Spring Boot's key-authenticated ingestion API.

```mermaid
flowchart LR
    Browser["Staff Browser<br/>http://127.0.0.1:8088"] -->|"HTTP :8088 -> :8080<br/>Only published host port"| FE["frontend<br/>Nginx 1.28 + React 19 SPA"]
    FE -->|"/api/v1/* reverse proxy<br/>404 on /internal/*"| BE["backend<br/>Spring Boot 4.2.0 (internal :8080)"]
    BE -->|"JDBC + Flyway V1-V8<br/>internal :5432"| PG[("postgres<br/>PostgreSQL 19.0 Alpine<br/>PGDATA=/var/lib/postgresql/19/docker")]
    PG --- VOL[("Volume: somnisense_postgres_data<br/>Mount: /var/lib/postgresql")]
    BE -->|"POST /internal/ai/evaluate-window<br/>X-Internal-API-Key (:8090)"| AI["ai-service<br/>FastAPI Model C v1.0.0 + SQE v1.0.1"]
    BE -->|"Start/Pause/Resume/Stop<br/>X-Internal-API-Key (:8095)"| SIM["simulator-worker<br/>FastAPI S1-S3 Engine (databaseAccess=false)"]
    SIM -->|"POST /api/v1/ingestion/readings<br/>X-API-Key (:8080)"| BE
```

---

## 5. End-to-End Data Flow

```mermaid
flowchart LR
    A["1. Staff Auth<br/>(Cookie + CSRF)"] --> B["2. Patient + Device<br/>& Session ACTIVE"]
    B --> C["3. Simulator S1-S3<br/>(1 Hz SpO2 / HR)"]
    C --> D["4. Ingestion API<br/>-> PostgreSQL 19"]
    D --> E["5. Scheduler Window<br/>60s + 300s Baseline"]
    E --> F["6. AI Grid &<br/>16 Predictors"]
    F --> G["7. SQE v1.0.1 Gate<br/>(Valid / Degraded / Reject)"]
    G -->|TRUSTWORTHY| H["8. Model C v1.0.0<br/>Score + Class (0.50)"]
    G -->|DEGRADED / REJECTED| I["8. Skip predict_proba<br/>Emit Reason Codes"]
    H --> J["9. Persist Prediction<br/>+ V8 SQE Metadata"]
    I --> J
    J --> K["10. React 2s Poll<br/>Render AI Analysis"]
```

---

## 6. Verified Technology Stack

| Layer | Technology | Verified Version / Artifact |
|---|---|---|
| **Frontend UI** | React, Vite, Recharts, Tailwind CSS, Sonner | React `^19.3.1`, Vite `v8.3.8`, Recharts `^3.11.0`, Tailwind `^4.3.5` |
| **Reverse Proxy** | `nginxinc/nginx-unprivileged` | `nginx/1.28.2` (`uid=101`, `server_tokens off`, `/internal/` blocked) |
| **Backend API** | Java (Temurin JDK/JRE), Spring Boot, Flyway | Java `21.0.13.1+2`, Spring Boot `4.2.0`, Flyway `V1`–`V8` (`clean-disabled=true`) |
| **Database** | `postgres:19.0-alpine3.23` | PostgreSQL `19.0` (persistent named volume `somnisense_postgres_data`) |
| **AI Service** | Python, FastAPI, Uvicorn, scikit-learn, SciPy, NumPy | Python `3.14.10`, FastAPI `0.163.1`, scikit-learn `1.9.1`, Model C `1.0.0`, SQE `1.0.1` |
| **Simulator Worker** | Python, FastAPI, Pydantic, NumPy | Python `3.14.10`, FastAPI `0.163.1`, NumPy `2.5.3` |
| **Containers & QA** | Docker Engine, Compose, JUnit, Pytest, Vitest, Playwright | Docker `29.9.3`, Compose `v5.7.1`, JUnit/Surefire, Pytest `9.1.1`, Vitest `5.1.2`, Playwright `1.65.2` |

---

## 7. Subsystem Breakdown

### Frontend Features (`frontend/`)
- Protected routes (`/login`, `/dashboard`, `/patients`, `/patients/new`, `/patients/:patientId`, `/devices`).
- Live patient workspace (`PatientMonitoringWorkspace.jsx`): 4 tabs (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), slide-over info sheets (`Patient info`, `Medical`, `Device`, `Session`), `2s` incremental polling (`180s` late-data overlap) that stops cleanly on `ENDED`, explicit `null` gap rendering (`connectNulls={false}`), sub-threshold score guard (`formatConfidenceScore`), uncalibrated score warning, and light/dark theme persistence.

### Backend Functionality (`backend/`)
- Cookie-session auth, CSRF enforcement, RBAC (`ADMIN` & `OPERATOR`), immediate session invalidation (`ActiveUserCheckFilter` -> `401`) on deactivation/role change, partial-acceptance reading ingestion (`IngestReadingsRequest`), idempotent prediction storage (`V5`), sliding-window scheduler + retry jobs (`SlidingWindowScheduler`, `InferenceJobService`), backfill coverage checks, and simulator generation fencing (`409` stale generation).

### AI Model Methodology & Specifications (`ai-service/`)
- **Training Cohort Provenance:** Curated SHHS (`v0.21.0`, `N = 96,659` 1 Hz windows across `50` patients; `49,382` positive [`51.09%`] / `47,277` negative).
- **Pipeline (`phase7_model_c:1.0.0`):** `SimpleImputer(strategy="median")` -> `StandardScaler` -> `LogisticRegression(L2, C=1.0, solver="lbfgs")`. Verified on startup against SHA-256 digests (`faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca` for `model_c_pipeline.joblib`, `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7` for `feature_schema.json`).
- **Windowing Contract:** `60`-second evaluation window, `10`-second stride, `360`-second strictly causal context (`300`-second rolling baseline buffer), decision threshold **`0.50`** (`temporal_availability_rule: t_avail = w_end`).
- **16 Predictors:** `spo2_mean`, `spo2_min`, `spo2_max`, `spo2_std`, `spo2_rolling_baseline`, `spo2_max_desaturation_depth`, `spo2_time_below_90`, `spo2_time_below_95`, `hr_mean`, `hr_min`, `hr_max`, `hr_std`, `hr_range`, `hr_slope`, `hr_sampled_rmssd`, `hr_mean_absolute_diff`.
- **Internal Cross-Validation Benchmark (`Gate 5`, 5-fold patient-clustered CV):** Pooled AUROC `0.850019` (`95% CI: [0.8032, 0.8859]`), Pooled AUPRC `0.817601` (`95% CI: [0.7337, 0.8846]`).
- **Disclosure:** Scores are **uncalibrated** (`ECE = 8.03%`, slope `0.8594` in internal OOF audit) and **independent external confirmatory validation (MESA Sleep) remains incomplete** pending dataset access approval.

### Sensor Quality Engine (`phase3b_sqe:1.0.1`)
- Active engine **`phase3b_sqe:1.0.1`** (adds `>=180s` joint freeze rules) alongside preserved legacy **`phase3b_sqe:1.0.0`** test parity.
- **Four Overall Statuses (`overallStatus`):** `TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`.
- **Three Model Gates (`modelGateStatus`):** `VALID`, `DEGRADED`, `REJECTED` (only `TRUSTWORTHY`/`VALID` windows reach Model C `predict_proba`; invalid/frozen/noisy/out-of-range windows skip inference without fabricating scores). Thresholds are engineering safety heuristics, not clinically cleared criteria.

### Simulator Architecture & Scenarios (`simulator-worker/`)
- Isolated FastAPI worker with `databaseAccess=false` generating deterministic waveforms for four scenarios: `normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, and `moderate_hypopnea`, plus fault-injection presets (`CLEAN`, `DEFAULT`, `DEGRADED`, `NOISY`, `PROLONGED_DISCONNECT`, `TRANSIENT_DROPOUT`).

### Database, Authentication & Security
- PostgreSQL `19.0` managed cleanly via Flyway `V1`–`V8` (`clean-disabled=true`, Hibernate `ddl-auto=validate`).
- Named volume `somnisense_postgres_data` mounted to `/var/lib/postgresql`.
- Three distinct 256-bit internal keys (`INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`), non-root container execution (`cap_drop: ALL`, `no-new-privileges: true`), and online `pg_dump -Fc` backup verification.

---

<a id="quick-start"></a>
## 8. Quick Start (Docker Compose)

> **Prerequisites:** Docker Desktop (WSL2 enabled on Windows) or Docker Engine + Compose v2+, plus Git. **No host Java, Python, Node.js, or PostgreSQL required.** Keep `.env.docker` strictly private on your workstation.

### Windows (PowerShell)
```powershell
# 1. Generate private local .env.docker & start all 5 containers
.\scripts\docker\start.ps1

# 2. Verify container health and diagnostics
.\scripts\docker\status.ps1
.\scripts\docker\health-check.ps1
.\scripts\docker\doctor.ps1

# 3. Normal subsequent start (skips rebuild)
.\scripts\docker\start.ps1 -NoBuild

# 4. Safe online backup (stored under git-ignored backups/)
.\scripts\docker\backup.ps1

# 5. Clean shutdown (preserves database volume; NEVER run 'down -v')
.\scripts\docker\stop.ps1
```

### Linux / macOS (Bash)
```bash
./scripts/docker/setup.sh
./scripts/docker/start.sh          # or ./scripts/docker/start.sh --no-build later
./scripts/docker/backup.sh
./scripts/docker/stop.sh
```

- **Open SOMNISENSE:** Visit **`http://127.0.0.1:8088`** *(recommended on Windows to avoid a ~2,000 ms IPv6 `::1` fallback delay on `localhost`)*.
- **Initial Login & Mandatory Password Rotation:** Read your workstation's local `SOMNISENSE_ADMIN_USERNAME` and `SOMNISENSE_ADMIN_PASSWORD` from `.env.docker` (never publish or screenshot them), then rotate the initial admin password via `POST /api/v1/auth/password` ([Security Policy](docs/team/TEAM_SECURITY_AND_CREDENTIAL_POLICY.md)).

For complete onboarding instructions, see [`docs/team/TEAM_HANDOVER_GUIDE.md`](docs/team/TEAM_HANDOVER_GUIDE.md) and [`docs/deployment/DOCKER_SETUP_GUIDE.md`](docs/deployment/DOCKER_SETUP_GUIDE.md).

---

<a id="testing--verification"></a>
## 9. Testing & Verification Summary (Phase 4.5 — `SOMNISENSE-MCA-RC1`)

| Suite / Check | Result | Scope & Evidence |
|---|---|---|
| **Spring Boot Backend** | **222 / 222 passed** (`37` suites, `65.999 s`) | Isolated ephemeral PG 19 ([Summary JSON](docs/qa/evidence/phase4_5/backend_surefire_summary.json)) |
| **AI Service (`pytest`)** | **22 / 22 passed** (`4.28 s`) | Model parity, SQE `1.0.1`/`1.0.0`, FastAPI contracts |
| **Simulator Worker (`pytest`)** | **10 / 10 passed** (`4.96 s`) | S1–S3 physics, lifecycle & fencing |
| **Phase 3D & Phase 3E Suites** | **10 / 10** & **3 / 3 passed** | UCDDB exploratory pipeline, MESA dry-run, replay adapter |
| **Frontend Vitest / ESLint / Build** | **15 / 15 passed**, **0 lint errors**, **Build 1.02 s** | UI components, prediction formatting, services |
| **Live Docker E2E & Browser UI** | **PASS (`0` console/5xx errors)** | `1440×900`, `820×1180`, `390×844` + Light/Dark + RBAC + `/internal/` `404` ([E2E Report](docs/qa/phase4_5/SOMNISENSE_PHASE_4_5_DOCKER_E2E_REPORT.md)) |
| **Controlled 10-Min Stability Test** | **PASS (`609.84 s`, `0` restarts, `0` 5xx)** | `619` readings, `56` predictions, `~832 MiB` RAM ([Stability Report](docs/qa/phase4_5/SOMNISENSE_PHASE_4_5_STABILITY_AND_PERFORMANCE_REPORT.md)) |

---

## 10. Repository Structure

```text
SomniSense_Team/
├── README.md                          # Project overview, architecture & onboarding entry point
├── compose.yaml                       # Five-service Docker Compose orchestration (PG 19 mount hardened)
├── .env.docker.example                # Safe template for local secret generation (never commit .env.docker)
├── frontend/                          # React 19 + Vite 8 SPA, Nginx config, Vitest specs
├── backend/                           # Spring Boot 4.2.0 API, security, Flyway V1-V8, JUnit suite
├── ai-service/                        # FastAPI AI sidecar, SQE v1.0.1 & frozen artifacts/model_c/
├── simulator-worker/                  # Deterministic S1-S3 synthetic physiology worker
├── scripts/
│   ├── docker/                        # setup, start, stop, status, logs, health-check, backup, doctor
│   └── qa/                            # Phase 3D, 3E, 4.1 & E2E verification harnesses
└── docs/
    ├── deployment/                    # Docker architecture, setup, backup/restore, ops & troubleshooting
    ├── team/                          # Handover, familiarisation, exercises, runbook, matrix & policies
    └── qa/                            # Phase 3-4.6 audit reports & sanitized evidence
```

---

<a id="project-team--contributors"></a>
## 11. Project Team & Contributors

### Core Five-Member Project Team

| Team Member | Confirmed Project Role | Contribution & Attribution Record |
|---|---|---|
| **Debjit Ghosh** (`lordsins000`) | **Project Lead, Machine Learning (ML), AI Model Development, API Integration & Technical Coordination** *(Primary Repository Owner)* | Project leadership & technical coordination; Model C `v1.0.0` architecture, SHHS preprocessing, `16`-predictor feature engineering, and inference integration; Sensor Quality Engine (`v1.0.1`) integration; Stage 1–4 backend/AI/Docker integration and end-to-end validation |
| **Aritra Das** (`AritraDas2003`) | **Backend Developer** *(Secondary Team Repository Owner)* | Core Spring Boot API foundation (auth, staff, patients, devices, assignments, sessions, readings), initial frontend setup, and live patient monitoring UI module (`feature/live-monitoring-ui`) |
| **Anurag Roy** | **Database Developer** | Verified commit (`fab7d3d`) on team `main`. Role confirmed; detailed module-level contribution record pending documentation. |
| **Diya Laha** | **Frontend Developer** | Role confirmed; detailed module-level contribution record pending documentation. |
| **Koninika Biswas** | **Frontend Developer** | Role confirmed; detailed module-level contribution record pending documentation. |

> **GitHub Contributors Graph & Historical Handle Attribution Note:** GitHub's automated Contributors chart reflects commits merged onto a repository's default branch matching verified GitHub email addresses. Historical Stage 1–4 commits used local Git identity `LEARN` (`le***0@gmail.com`) on feature branches, and historical commit `65b0e87` carries the GitHub handle `Diya019` (left unmapped to confirmed member names unless verified by the project lead). All historical Git authorship is preserved transparently in [`GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md`](docs/qa/phase4_6/GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md) rather than rewriting shared Git history; Phase 4.2B–4.6 integration commits in `lordsins000/SomniSense-Minor-Project-Final` identify Debjit Ghosh directly.

---

## 12. Known Limitations & Future Scope

### Known Limitations
1. **Non-Clinical Prototype Only:** No regulatory clearance; strictly for academic evaluation using synthetic records.
2. **External Clinical Validation Pending:** Model C was trained/evaluated on SHHS `v0.21.0`; exploratory UCDDB analysis showed domain shift, and MESA Sleep confirmatory evaluation awaits approved data access.
3. **Uncalibrated Output Scores:** `confidenceScore` is a raw logistic score around threshold `0.50` (`ECE = 8.03%`), not calibrated disease probability.
4. **Synthetic Telemetry Only:** All streams come from mathematical `S1–S3` models, not real pulse-oximeter hardware.
5. **Single-Host Stability Scope:** Verified in a `10`-minute (`609.84 s`) local workstation run (`not` multi-hour HA production).
6. **Operational & Credential Hygiene:** Local workstation initial bootstrap admin password rotation remains an explicit manual action via `POST /api/v1/auth/password`; independent onboarding across all teammate laptops remains pending confirmation.

### Future Scope
- Execute approved external confirmatory validation on **MESA Sleep**.
- Integrate authenticated physical wearable `SpO₂`/`HR` telemetry streams (BLE / gateway ingestion).
- Add in-app self-service password change & `ADMIN` staff management screens (backend REST APIs already exist).
- Pin immutable `@sha256:` digests across Dockerfiles, add external TLS reverse-proxy termination, and automate off-host PostgreSQL backups for multi-user hosting.

---

## 13. Detailed Documentation

- **Onboarding & Learning:** [Team Handover Guide](docs/team/TEAM_HANDOVER_GUIDE.md) · [System Familiarisation Guide](docs/team/SOMNISENSE_SYSTEM_FAMILIARISATION_GUIDE.md) · [Practical Exercises (1–10)](docs/team/TEAM_SYSTEM_PRACTICAL_EXERCISES.md) · [Responsibility Matrix](docs/team/TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md)
- **Demonstrations & Security:** [Demonstration Runbook & Mock Viva](docs/team/SOMNISENSE_DEMONSTRATION_RUNBOOK.md) · [Team Security & Credential Policy](docs/team/TEAM_SECURITY_AND_CREDENTIAL_POLICY.md) · [Project Status & Next Steps](docs/team/PROJECT_STATUS_AND_NEXT_STEPS.md)
- **Docker & Operations:** [Docker Setup Guide](docs/deployment/DOCKER_SETUP_GUIDE.md) · [Docker Architecture](docs/deployment/DOCKER_ARCHITECTURE.md) · [Database Backup & Restore](docs/deployment/DATABASE_BACKUP_AND_RESTORE.md) · [Operations & Health Monitoring](docs/deployment/OPERATIONS_AND_HEALTH_MONITORING.md)
- **QA, Release & Git Governance:** [Release Candidate Manifest (`SOMNISENSE-MCA-RC1`)](docs/qa/phase4_5/SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md) · [Phase 4.5 Final Acceptance](docs/qa/phase4_5/SOMNISENSE_PHASE_4_5_FINAL_ACCEPTANCE_REPORT.md) · [Phase 4.6 Final Acceptance](docs/qa/phase4_6/SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md) · [Migration Completion Report](docs/qa/phase4_6/SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md) · [Current Repository Audit](docs/qa/phase4_6/SOMNISENSE_CURRENT_REPOSITORY_AUDIT.md) · [Post-Migration Documentation Reconciliation](docs/qa/phase4_6/SOMNISENSE_POST_MIGRATION_DOCUMENTATION_RECONCILIATION_REPORT.md) · *(Historical pre-migration plan: [Recommended Git Integration Plan](docs/qa/phase4_6/RECOMMENDED_GIT_INTEGRATION_PLAN.md))*
