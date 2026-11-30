# SOMNISENSE — Team Handover & Setup Guide

**Document Owner:** Release Engineering / DevOps  
**Branch:** `stage4/continuous-monitoring-simulator`  
**Audience:** All 5 SOMNISENSE team members, academic reviewers, and future maintainers  

---

## 1. Purpose & Deployment Model

SOMNISENSE runs as a self-contained, five-container Docker Compose stack. Teammates **do not** need to install Java, Maven, Python, Node.js, npm, or PostgreSQL on their host machine for normal operation or demonstrations.

> [!IMPORTANT]
> **Every teammate deploys an independent local stack.** PostgreSQL data is stored locally in each machine's Docker named volume (`somnisense_postgres_data`). There is no shared cloud database, no shared runtime session store, and no shared `.env.docker` file.

---

## 2. System Architecture

Only the unprivileged Nginx frontend container publishes a host port (`127.0.0.1:8088` by default). PostgreSQL, Spring Boot, the Python AI service, and the Python simulator worker communicate exclusively inside the private bridge network (`somnisense_somnisense-net`).

```mermaid
flowchart LR
    Browser["Browser<br/>http://127.0.0.1:8088"] -->|"HTTP :8088 -> :8080<br/>Only published port"| FE["frontend<br/>nginx-unprivileged:1.28-alpine"]
    FE -->|"/api/v1/* proxy"| BE["backend<br/>Spring Boot 4.2.0 / Temurin 21<br/>internal :8080"]
    BE -->|"JDBC + Flyway V1-V8<br/>internal :5432"| PG[("postgres<br/>PostgreSQL 19.0 Alpine<br/>PGDATA=/var/lib/postgresql/19/docker")]
    PG --- VOL[("Named Volume<br/>somnisense_postgres_data<br/>-> /var/lib/postgresql")]
    BE -->|"POST /internal/ai/predict<br/>X-Internal-API-Key :8090"| AI["ai-service<br/>FastAPI / Python 3.14<br/>Model C v1.0.0 + SQE v1.0.1"]
    BE -->|"Control API<br/>X-Internal-API-Key :8095"| SIM["simulator-worker<br/>FastAPI / Python 3.14"]
    SIM -->|"POST /api/v1/ingestion/readings<br/>X-API-Key :8080"| BE
```

---

## 3. Verified Technology & Runtime Stack

| Layer | Component | Verified Version / Artifact |
|---|---|---|
| Container Runtime | Docker Desktop / Engine & Compose | Docker `29.9.3`, Docker Compose `v5.7.1`, Desktop `4.100.1` (WSL2 / Linux `amd64`) |
| Reverse Proxy / UI Host | `nginxinc/nginx-unprivileged:1.28-alpine` | `nginx/1.28.2` |
| Frontend Build & App | Node (`node:24-alpine`), React, Vite | React `^19.3.1`, Vite `^8.3.6`, Recharts `^3.11.0`, Tailwind CSS `^4.3.5` |
| Backend Service | `eclipse-temurin:21-jre-alpine`, Spring Boot | OpenJDK `21.0.13.1+2`, Spring Boot `4.2.0`, Flyway `V1`–`V8` |
| Database | `postgres:19.0-alpine3.23` | PostgreSQL `19.0` |
| AI Inference Service | `python:3.14-slim-trixie`, FastAPI, scikit-learn | Python `3.14.10`, FastAPI `0.163.1`, scikit-learn `1.9.1`, Model C `phase7_model_c:1.0.0`, SQE `phase3b_sqe:1.0.1` |
| Simulator Worker | `python:3.14-slim-trixie`, FastAPI, NumPy | Python `3.14.10`, FastAPI `0.163.1`, NumPy `2.5.3` |

For exact frozen model hashes and SHA-256 verification metadata, see [`docs/deployment/DOCKER_ARCHITECTURE.md`](../deployment/DOCKER_ARCHITECTURE.md) and [`docs/qa/phase4_3a/SOMNISENSE_PHASE_4_3A_POSTGRESQL_REMEDIATION_REPORT.md`](../qa/phase4_3a/SOMNISENSE_PHASE_4_3A_POSTGRESQL_REMEDIATION_REPORT.md).

---

## 4. Host Prerequisites (All 5 Team Members)

### Windows 10 / 11 (Standard Team Workstation)
1. **Windows 10/11 64-bit** with hardware virtualization enabled in BIOS/UEFI.
2. **WSL2** installed and updated (`wsl --update` in an elevated PowerShell prompt).
3. **Docker Desktop for Windows** (`4.100.1` or newer recommended) configured with the **WSL2 backend** running (`docker info` exits `0`).
4. **Git** (`2.40+`) with standard line-ending awareness (`.sh` scripts use LF).
5. **Hardware:** Minimum 8 GB RAM (16 GB recommended for smooth multi-container builds + browser rendering) and ~8 GB free disk space for Docker images, build cache, and database snapshots.

### macOS / Linux
1. **Docker Desktop (macOS)** or **Docker Engine + Compose plugin v2+ (Linux)** running cleanly (`docker compose version`).
2. **Git** and **Bash** (`chmod +x scripts/docker/*.sh` if file permissions need restoration).

---

## 5. First-Time Local Setup (11 Steps)

Execute these commands from the repository root (`SomniSense_Team`):

1. **Pull or clone the repository** and switch to the active integration branch:
   ```powershell
   git status
   git branch --show-current
   ```
   Confirm you are on `stage4/continuous-monitoring-simulator`.

2. **Verify no private environment file or backup archive is tracked by Git:**
   ```powershell
   git check-ignore -v .env.docker
   ```

3. **Inspect the template environment file** [`.env.docker.example`](../../.env.docker.example) to understand required variables (`APP_PORT`, `POSTGRES_*`, `SOMNISENSE_ADMIN_*`, internal service keys). Never commit real credentials.

4. **Generate your private local `.env.docker` file:**
   - **Windows (PowerShell):**
     ```powershell
     .\scripts\docker\setup.ps1
     ```
   - **Linux / macOS (Bash):**
     ```bash
     ./scripts/docker/setup.sh
     ```
   This script creates a local git-ignored `.env.docker` with cryptographically generated secrets. Keep it strictly on your workstation.

5. **Build and start all 5 containers:**
   - **Windows:**
     ```powershell
     .\scripts\docker\start.ps1
     ```
   - **Linux / macOS:**
     ```bash
     ./scripts/docker/start.sh
     ```
   Subsequent starts without code changes can skip image rebuilds with `-NoBuild` (Windows) or `--no-build` (Linux/macOS).

6. **Wait for and verify container health:**
   ```powershell
   .\scripts\docker\status.ps1
   .\scripts\docker\health-check.ps1
   ```
   Confirm all five services (`postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend`) report `running` and `healthy`.

7. **Run non-destructive environment diagnostics:**
   ```powershell
   .\scripts\docker\doctor.ps1
   ```
   Verify `AI_READY`, `SIM_READY`, `/api/v1/health`, port exposure (`127.0.0.1:8088` only), and Flyway schema status.

8. **Open the application in your browser:**
   Navigate to `http://127.0.0.1:8088` *(recommended on Windows to avoid a ~2,000 ms IPv6 `localhost` fallback timeout identified in Phase 4.5; `http://localhost:8088` also works)*.

9. **Sign in as initial administrator:**
   Read `SOMNISENSE_ADMIN_USERNAME` and `SOMNISENSE_ADMIN_PASSWORD` locally from your private `.env.docker` file and log in on `/login`. *(Never paste `.env.docker` values into screenshots, chat logs, commits, or terminal recordings.)*

10. **Mandatory post-bootstrap password rotation:**
    Immediately change the initial admin password (12–72 characters) via `POST /api/v1/auth/password` as documented in [`TEAM_SECURITY_AND_CREDENTIAL_POLICY.md`](TEAM_SECURITY_AND_CREDENTIAL_POLICY.md#4-initial-admin-password-rotation-procedure).

11. **Stop safely when finished (without `-v`):**
    ```powershell
    .\scripts\docker\stop.ps1
    ```
    Your PostgreSQL database, patients, sessions, and predictions persist in `somnisense_postgres_data`.

---

## 6. Repository & Operational Directory Structure

| Path | Responsibility |
|---|---|
| [`frontend/`](../../frontend) | React 19 + Vite 8 clinical monitoring SPA, Nginx runtime config, Vitest specs |
| [`backend/`](../../backend) | Spring Boot 4.2.0 API, cookie/CSRF security, Flyway `V1`–`V8`, JPA entities, integration & unit tests |
| [`ai-service/`](../../ai-service) | FastAPI wrapper for frozen Model C `v1.0.0` + Sensor Quality Engine `v1.0.1` |
| [`simulator-worker/`](../../simulator-worker) | Deterministic physiological waveform & sleep-apnea scenario generator |
| [`ai-service/artifacts/model_c/`](../../ai-service/artifacts/model_c) | Frozen Model C `phase7_model_c:1.0.0` artifacts (`model_c_pipeline.joblib`, `model_metadata.json`, `feature_schema.json`, `model_manifest.json`, `inference.py`) |
| [`scripts/docker/`](../../scripts/docker) | Setup, start, stop, status, logs, health check, backup, and doctor scripts (`.ps1` / `.sh`) |
| [`docs/deployment/`](../deployment) | Docker architecture, setup guide, troubleshooting, security/persistence, backup/restore, operations |
| [`docs/team/`](.) | Team handover guide, demo runbook, security policy, project status, release checklist |
| [`docs/qa/`](../qa) | Phase 4 through 4.6 verification reports, repository migration/audit/reconciliation records, and sanitized evidence |

---

## 7. Git Synchronisation & Post-Migration Repository State

Dual-repository ownership migration executed cleanly on 2026-11-30 ([Migration Completion Report](../qa/phase4_6/SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md)):

- **Official Primary Repository (`origin`):** `https://github.com/lordsins000/SomniSense-Minor-Project-Final.git` (maintained by Project Lead **Debjit Ghosh**). Phase 4.2B–4.6 code, Docker, QA, evidence, and migration completion commits sit committed and pushed on `origin/stage4/continuous-monitoring-simulator` (`e7272fec`) and integrated on `origin/main` (`c4942a69`, preserving `fab7d3d` ancestry).
- **Secondary Team Mirror (`team`):** `https://github.com/AritraDas2003/SomniSense.git` (owned by **Aritra Das**). `team/stage4/continuous-monitoring-simulator` is synchronized at `e7272fec`, while `team/main` (`fab7d3da`) and `team/feature/live-monitoring-ui` (`015e9de7`) remain untouched.
- **Documentation Updates Awaiting Final Publication:** Post-migration team-structure, freeze/checklist/status reconciliations, and Phase 4.6 audit/reconciliation reports reside locally above `e7272fec` awaiting final review, commit, and push by the project lead.

Before pulling, editing, or committing locally:
1. For teammate repository setup: once collaborator invitation `347429382` is accepted (`AritraDas2003`) or access is granted, pull `stage4/continuous-monitoring-simulator` from `origin` (`https://github.com/lordsins000/SomniSense-Minor-Project-Final.git`) or `team` (`https://github.com/AritraDas2003/SomniSense.git`).
2. Run `git status --short` and verify `.env.docker`, `backups/`, `*.dump`, `*.sql.gz`, and `docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` **do not** appear anywhere in staged or untracked output.
3. Never run `git push --force` and never push local `main` to `team/main`.

---

## 8. Five-Member Independent Workstation Verification Procedure

Every teammate maintains **their own** `.env.docker`, Docker volume (`somnisense_postgres_data`), admin/operator credentials, synthetic patients, monitoring sessions, and simulator runs (zero shared runtime DB). Complete and record all 13 checks locally after pulling the integrated branch:

- [ ] Docker Engine & Compose respond (`docker info` & `docker compose version` exit `0`)
- [ ] Private `.env.docker` generated locally via `setup.ps1` / `setup.sh` and confirmed git-ignored (`git check-ignore -v .env.docker`)
- [ ] All 5 containers built/started (`start.ps1` / `start.sh`) and report `running` + `healthy` (`status.ps1`, `health-check.ps1`)
- [ ] Flyway `V1`–`V8` reports 8/8 `success=true` (`doctor.ps1`)
- [ ] Application loads cleanly at `http://127.0.0.1:8088` with zero browser console errors
- [ ] Login works and initial admin password rotated via `POST /api/v1/auth/password`
- [ ] Patient creation (`/patients/new`) succeeds cleanly using synthetic data
- [ ] Device registration/assignment (`/devices`) links device to synthetic patient
- [ ] Monitoring session starts (`ACTIVE`), streams readings (`normal_sleep` / `severe_osa`), and reaches `ENDED`
- [ ] AI Analysis displays Model C (`phase7_model_c:1.0.0`) output after ~65s with non-diagnostic disclaimer
- [ ] SQE (`phase3b_sqe:1.0.1`) renders `overallStatus` (`TRUSTWORTHY`, etc.) and channel badges accurately
- [ ] Light/Dark theme toggles cleanly and persistence holds across `stop.ps1` -> `start.ps1 -NoBuild`
- [ ] Online backup test (`backup.ps1` / `backup.sh`) verifies via `pg_restore --list`

### Teammate Onboarding Status Tracker

| Seat / Owner | Confirmed Role | Independent Verification Status | Sign-Off Date / Notes |
|---|---|---|---|
| **Debjit Ghosh** *(Project Lead & Primary Repo Owner)* | Project Lead, Machine Learning (ML), AI Model Development, API Integration & Technical Coordination | **Workstation 1 verified** | Phase 4.3A, 4.4 & 4.5 PASS (`127.0.0.1:8088`); manual admin password rotation open (`P45-SEC-01`) |
| **Aritra Das** *(Secondary Team Repo Owner)* | Backend Developer | **Pending independent verification** | Collaborator invitation `347429382` pending acceptance + independent workstation run |
| **Anurag Roy** | Database Developer | **Pending independent verification** | Awaiting independent setup & Exercises 1–10 verification |
| **Diya Laha** | Frontend Developer *(Frontend application development)* | **Pending independent verification** | Awaiting independent setup & Exercises 1–10 verification |
| **Koninika Biswas** | Frontend Developer *(Frontend interface development & integration)* | **Pending independent verification** | Awaiting independent setup & Exercises 1–10 verification |
