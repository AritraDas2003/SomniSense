# SOMNISENSE — Phase 4.3A PostgreSQL Remediation Report

**Date:** 2026-11-29  
**Phase:** 4.3A — Minimal Safe Docker Volume Mount Fix & Full-Stack Startup

---

## 1. Minimal Safe Fix Applied

Three surgical edits were made (zero application source, zero Flyway SQL, zero Model C, zero SQE, and zero security-control changes; named volume `somnisense_postgres_data` was strictly preserved without `down -v`):

| File Modified | Change Applied | Rationale |
| --- | --- | --- |
| [compose.yaml](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/compose.yaml#L11-L12) | Updated `postgres.volumes` from `postgres-data:/var/lib/postgresql/data` to `postgres-data:/var/lib/postgresql` | Matches `postgres:19.0-alpine3.23` (`VOLUME /var/lib/postgresql`, `PGDATA=/var/lib/postgresql/19/docker`) and reuses the existing `somnisense_postgres_data` volume cleanly |
| [DOCKER_SETUP_GUIDE.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/deployment/DOCKER_SETUP_GUIDE.md#L75) | Clarified named volume mount path (`/var/lib/postgresql` for PostgreSQL 19) | Keeps operations documentation accurate |
| [DOCKER_SECURITY_AND_DATA_PERSISTENCE.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/deployment/DOCKER_SECURITY_AND_DATA_PERSISTENCE.md#L30) | Documented `/var/lib/postgresql` mount and `PGDATA=/var/lib/postgresql/19/docker` | Aligns persistence docs with container reality |

---

## 2. Step-by-Step Controlled Recovery Validation

1. **Isolated PostgreSQL Recreate & 62-Second Stability Hold:**
   - Executed `docker compose --env-file .env.docker up -d postgres`.
   - `somnisense-postgres-1` mounted `somnisense_postgres_data` at `/var/lib/postgresql`, ran `initdb` into `/var/lib/postgresql/19/docker`, created `somnisense_db`, and reported `INITIAL_HEALTH=healthy`.
   - `pg_isready` returned `/run/postgresql:5432 - accepting connections`.
   - Held for 62 seconds: `AFTER_62S_HEALTH=healthy`, `RESTART_COUNT=0`.
2. **Full 5-Service Stack Launch (`.\scripts\docker\start.ps1 -NoBuild`):**
   - `postgres`, `ai-service`, and `simulator-worker` reached `healthy`.
   - `backend` started `BackendApplication` in `5.079s`, applied all 8 Flyway migrations (`V1`–`V8`, `success = t` across 8 rows), ran `AdminBootstrap` (`Created initial ADMIN account 'admin'`), and reached `healthy`.
   - `frontend` started Nginx and reached `healthy`; `health-check.ps1` verified `/healthz` (`200`) and `/api/v1/health` (`UP`).
3. **Full Containerized Application & Persistence Proof:**
   - Chromium Playwright run against `http://localhost:8088` verified first-admin login, unauth `401` / missing-CSRF `403`, `/internal/*` Nginx `404` block, `ADMIN` `200` / `OPERATOR` `403` RBAC, `severe_osa` simulation, `66` readings ingested, `1` Model C `v1.0.0` + SQE `phase3b_sqe:1.0.1` `TRUSTWORTHY (SpO2: VALID, HR: VALID)` prediction displayed with uncalibrated score disclosure, and clean session termination (`ENDED`).
   - Executed ordinary `.\scripts\docker\stop.ps1` (`docker compose down` preserving volume) followed by `.\scripts\docker\start.ps1 -NoBuild`.
   - Verified all 5 containers returned `healthy`, Flyway remained clean (`flyway_ok = 8`), and post-restart Chromium + PostgreSQL queries confirmed persistence (`users=2`, `patients=1` (`PT-UBAPY9YJ`), `sessions=1`, `readings=66`, `predictions=1`, `persistenceVerified=true`).
