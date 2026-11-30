# SOMNISENSE Phase 4.4 — Deployment Readiness Report

**Phase:** 4.4 — Deployment Readiness, Team Handover & Operational Hardening  
**Branch:** `stage4/continuous-monitoring-simulator`  
**Base HEAD:** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` (plus uncommitted Phase 4.2B–4.4 working tree)  
**Verdict:** **PASS** (Ready for Team Deployment & Academic Demonstration)

---

## 1. Live Deployment Health Audit (Workstream A)

Executed via [`scripts/docker/status.ps1`](../../../scripts/docker/status.ps1), [`scripts/docker/health-check.ps1`](../../../scripts/docker/health-check.ps1), and [`scripts/docker/doctor.ps1`](../../../scripts/docker/doctor.ps1) (full sanitized output recorded in [`doctor_diagnostics_output.txt`](../evidence/phase4_4/doctor_diagnostics_output.txt)):

| Metric / Layer | Observed Result |
|---|---|
| Docker Engine / Compose | Client `29.9.3`, Server `29.9.3` (`linux/amd64`), Compose `v5.7.1` |
| `postgres` (`postgres:19.0-alpine3.23`) | `status=running`, `health=healthy`, `restarts=0`, internal `5432/tcp` only |
| `ai-service` (`somnisense-ai-service`) | `status=running`, `health=healthy`, `restarts=0`, internal `8090/tcp` only |
| `simulator-worker` (`somnisense-simulator-worker`) | `status=running`, `health=healthy`, `restarts=0`, internal `8095/tcp` only |
| `backend` (`somnisense-backend`) | `status=running`, `health=healthy`, `restarts=0`, internal `8080/tcp` only |
| `frontend` (`somnisense-frontend`) | `status=running`, `health=healthy`, `restarts=0`, host-bound `127.0.0.1:8088->8080/tcp` |
| Docker Network & Volume | `somnisense_somnisense-net` (`bridge`), `somnisense_postgres_data` (`local`) |
| HTTP Endpoints (`http://localhost:8088`) | `/healthz` => `200`, `/api/v1/health` => `UP` |
| PostgreSQL 19 Readiness & Data | `pg_isready` passing; `users=2`, `patients=1` (`PT-UBAPY9YJ`), `sessions=1` (`SES-20261129-LS8LH9`), `readings=66`, `predictions=1` (`APNEA_EVENT`), `flyway_ok=8` |

---

## 2. Gate 2 Non-Destructive Auth, CSRF, RBAC & Readiness Probe

Recorded in [`gate2_live_verification.json`](../evidence/phase4_4/gate2_live_verification.json) without altering passwords, roles, or synthetic database rows:

- Unauthenticated `GET /api/v1/patients` -> **`401`**
- Missing-CSRF `POST /api/v1/auth/login` -> **`403`**
- Valid CSRF + `POST /api/v1/auth/login` -> **`200`** (`username=admin`, `role=ADMIN`)
- Admin RBAC `GET /api/v1/users` -> **`200`** (`users_count=2`, roles `["ADMIN", "OPERATOR"]`)
- Synthetic monitoring state intact -> `GET /api/v1/patients` (`200`, `1` patient `PT-UBAPY9YJ`), `GET /api/v1/sessions` (`200`, `1` session), `/readings/latest` (`200`), `/predictions/latest` (`200`, `hasPrediction=true`)
- `POST /api/v1/auth/logout` -> **`204`**
- Internal readiness:
  - `/internal/ai/ready` => `status=READY`, `modelVersion=phase7_model_c:1.0.0`, `authConfigured=true`, `modelSha256=faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca`, `schemaSha256=c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7`
  - `/internal/sim/ready` => `status=READY`, `databaseAccess=false`

---

## 3. Docker Reproducibility & Digest Audit (Workstream G)

Per Phase 4.4 operational assessment (no Dockerfile modifications performed to avoid breaking verified builds):

| Definition File | Referenced Image | Digest Pinned in Source (`@sha256:`) | Local RepoDigest Observed |
|---|---|---|---|
| `compose.yaml` | `postgres:19.0-alpine3.23` | `false` (minor/OS tag) | `postgres@sha256:40ad7e457013448b5522c6c5d30dccb8248959c41adc0e56c1785be4293bbd67` |
| `backend/Dockerfile` | `eclipse-temurin:21-jdk-alpine`, `21-jre-alpine` | `false` (major/JRE tag) | Not retained as standalone tag in BuildKit cache |
| `frontend/Dockerfile` | `node:24-alpine`, `nginxinc/nginx-unprivileged:1.28-alpine` | `false` | Not retained as standalone tag in BuildKit cache |
| `ai-service/Dockerfile` | `python:3.14-slim-trixie` | `false` | Not retained as standalone tag in BuildKit cache |
| `simulator-worker/Dockerfile` | `python:3.14-slim-trixie` | `false` | Not retained as standalone tag in BuildKit cache |

**Assessment:** Versioned tags provide predictable builds for academic/team evaluation, while full immutable production determinism in future releases should pin exact `@sha256:` image digests across all Dockerfiles.
