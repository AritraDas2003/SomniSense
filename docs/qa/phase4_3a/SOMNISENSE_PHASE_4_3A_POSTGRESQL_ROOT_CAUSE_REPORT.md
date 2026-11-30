# SOMNISENSE — Phase 4.3A PostgreSQL Root Cause Report

**Date:** 2026-11-29  
**Phase:** 4.3A — PostgreSQL Startup & Health-Check Failure Investigation  
**Target Service / Container:** `postgres` (`somnisense-postgres-1`, `postgres:19.0-alpine3.23`)  

---

## 1. Incident Summary

During the initial live Docker execution of `.\scripts\docker\start.ps1`, Docker Desktop (`Engine 29.9.3`, `Compose 5.7.1`, Linux/AMD64 via WSL2) built all four application images cleanly and pulled `postgres:19.0-alpine3.23`. `ai-service` and `simulator-worker` reached `healthy`, while `somnisense-postgres-1` entered an `ExitCode=1` crash/restart loop and Compose aborted dependent startup with:

```text
dependency failed to start: container somnisense-postgres-1 is unhealthy
```

---

## 2. Diagnostic Evidence Collected Before Any Edit

### A. Container State & Health History (`docker inspect somnisense-postgres-1`)
- **Container ID:** `9812862bd337c04ef5d4d917b50bc50f158284a52e8b3aa7a07dea9ec97bcc2c`
- **Image ID:** `sha256:40ad7e457013448b5522c6c5d30dccb8248959c41adc0e56c1785be4293bbd67` (`postgres:19.0-alpine3.23`, `amd64`)
- **Entrypoint / Cmd:** `["docker-entrypoint.sh"]` / `["postgres"]`
- **State at Inspection:** `Status="restarting"`, `ExitCode=1`, `RestartCount=12`, `Health={"Status":"unhealthy","FailingStreak":0,"Log":[]}` (`postgres` exited immediately inside `docker-entrypoint.sh` before health probes ran).
- **Container Mounts Before Fix:**
  1. Anonymous volume `d432ce79...` mounted at **`/var/lib/postgresql`** (auto-created because the image defines `VOLUME ["/var/lib/postgresql"]`)
  2. Named volume **`somnisense_postgres_data`** mounted at **`/var/lib/postgresql/data`**

### B. Image Configuration (`docker image inspect postgres:19.0-alpine3.23`)
- `PGDATA=/var/lib/postgresql/19/docker`
- `Volumes={"/var/lib/postgresql":{}}`

### C. Sanitized Container Logs (`docker compose --env-file .env.docker logs --no-color --tail=300 postgres`)
```text
postgres-1  | Error: in 18+, these Docker images are configured to store database data in a
postgres-1  |        format which is compatible with "pg_ctlcluster" (specifically, using
postgres-1  |        major-version-specific directory names).  This better reflects how
postgres-1  |        PostgreSQL itself works, and how upgrades are to be performed.
postgres-1  |
postgres-1  |        See also https://github.com/docker-library/postgres/pull/1259
postgres-1  |
postgres-1  |        Counter to that, there appears to be PostgreSQL data in:
postgres-1  |          /var/lib/postgresql/data (unused mount/volume)
postgres-1  |
postgres-1  |        This is usually the result of upgrading the Docker image without
postgres-1  |        upgrading the underlying database using "pg_upgrade" (which requires both
postgres-1  |        versions).
postgres-1  |
postgres-1  |        The suggested container configuration for 18+ is to place a single mount
postgres-1  |        at /var/lib/postgresql which will then place PostgreSQL data in a
postgres-1  |        subdirectory, allowing usage of "pg_upgrade --link" without mount point
postgres-1  |        boundary issues.
```

### D. Persistent Volume & `.env.docker` Verification (Sanitized)
- Read-only inspection of `somnisense_postgres_data` (`docker run --rm -v somnisense_postgres_data:/vol:ro ... ls -la /vol`) confirmed the volume existed (`CreatedAt=2026-11-29T15:26:51Z`) and was completely empty (`docker-entrypoint.sh` exited prior to `initdb`, so zero database files existed).
- `.env.docker` key-length check confirmed all 13 variables were present and non-empty without exposing secret values (`POSTGRES_DB` len=13, `POSTGRES_USER` len=8, `POSTGRES_PASSWORD` len=48, `SOMNISENSE_ADMIN_PASSWORD` len=20, `INGESTION_API_KEY` len=64, `AI_SERVICE_API_KEY` len=64, `SIM_WORKER_INTERNAL_KEY` len=64).

---

## 3. Formal Root Cause Classification

- **Primary Root Cause:** **Category 3 / 6 — Volume Mount Path / PostgreSQL 18+ Image Convention Mismatch (`postgres:19.0-alpine3.23` vs `compose.yaml`).**
  - Official `postgres:18+` Docker images declare `VOLUME /var/lib/postgresql` and store data under `PGDATA=/var/lib/postgresql/<major>/docker` (`/var/lib/postgresql/19/docker`).
  - `compose.yaml` mounted `postgres-data` at the legacy PostgreSQL ≤17 target `/var/lib/postgresql/data`, creating an unused sub-mount inside `/var/lib/postgresql` that triggered `docker-entrypoint.sh`'s fail-safe abort (`ExitCode=1`) before `initdb`.
- **Secondary Symptoms:** Endless `Restarting (1)` loop -> `Health.Status = "unhealthy"` -> Compose dependency failure blocking `backend` and `frontend`.
- **Non-Causes Ruled Out:** Database credentials mismatch, host port `5432` conflict (none published), corrupted volume data, broken Flyway SQL (`V1`–`V8`), or faulty `pg_isready` health check command.
