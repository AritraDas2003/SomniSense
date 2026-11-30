# SOMNISENSE — Docker Setup & Operations Guide

**Scope:** Local academic & demonstration deployment using Docker Compose across Windows (PowerShell), macOS, and Linux (Bash).  
**Important:** SomniSense is an **educational, simulator-first prototype**, not a medical device and not validated for clinical deployment. Never store `.env.docker` in version control or expose containers directly to untrusted public networks without TLS and external secret management.

---

## 1. Prerequisites

Only Docker is required on the host for normal containerised execution (no separate Java, Maven, Python, PostgreSQL, or Node.js installation needed):

- **Windows:** Docker Desktop (Linux containers / WSL 2 backend) + PowerShell 5.1+ or 7+
- **macOS / Linux:** Docker Desktop or Docker Engine + `docker compose` plugin + Bash (`openssl` or `/dev/urandom`)
- **CPU Architectures Supported by Selected Base Images:** `amd64` and `arm64`
- **Free Host Port:** Default `127.0.0.1:8088` (avoids host port `8080` and host PostgreSQL `5432`)

---

## 2. One-Command Startup

### Windows PowerShell
```powershell
.\scripts\docker\start.ps1
```

### Linux / macOS (Bash)
```bash
chmod +x scripts/docker/*.sh
./scripts/docker/start.sh
```

What `start` does automatically:
1. Checks Docker CLI, Docker Engine daemon, and `docker compose` plugin.
2. Runs `setup` (`setup.ps1` / `setup.sh`) to generate `.env.docker` with distinct 256-bit hex secrets (`INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`, `POSTGRES_PASSWORD`) and an initial administrator password if `.env.docker` does not exist yet (and refuses to silently generate new DB credentials if an existing `somnisense_postgres_data` volume already exists).
3. Validates `compose.yaml` against `.env.docker` and checks that `APP_PORT` (`8088`) is free.
4. Builds all five images (`postgres:19.0-alpine3.23`, `ai-service`, `simulator-worker`, `backend`, `frontend`) and starts services in dependency-health order (`V1`–`V8` Flyway migrations run automatically).
5. Waits for all five health checks and verifies `http://localhost:8088/healthz` and `http://localhost:8088/api/v1/health`.

---

## 3. Initial Administrator Access & Password Rotation

- **Application URL:** `http://localhost:8088` (use `localhost`, not a different hostname, so `SameSite=Lax` cookies align cleanly).
- On first startup when `users` is empty, `SOMNISENSE_ADMIN_USERNAME` (default `admin`) is created with the generated `SOMNISENSE_ADMIN_PASSWORD` saved in `.env.docker` and printed once to stdout.
- Subsequent startups preserve the existing database users and do **not** re-print `.env.docker` passwords.
- Administrators and operators should change initial/temporary passwords via the application's authenticated password-change API (`POST /api/v1/auth/change-password`) with CSRF protection once signed in.

---

## 4. Day-to-Day Operations

| Task | Windows PowerShell | Linux / macOS / Direct Docker Compose |
| --- | --- | --- |
| **Start / Build** | `.\scripts\docker\start.ps1` | `./scripts/docker/start.sh` |
| **Start (skip rebuild)** | `.\scripts\docker\start.ps1 -NoBuild` | `./scripts/docker/start.sh --no-build` |
| **Status / Health** | `.\scripts\docker\status.ps1` | `docker compose --env-file .env.docker ps -a` |
| **Health Verification** | `.\scripts\docker\health-check.ps1` | `docker compose --env-file .env.docker ps` + `curl http://localhost:8088/api/v1/health` |
| **Logs (all / filtered)** | `.\scripts\docker\logs.ps1` / `.\scripts\docker\logs.ps1 backend` | `docker compose --env-file .env.docker logs --tail=150 [service]` |
| **Safe Stop (keeps DB)** | `.\scripts\docker\stop.ps1` | `./scripts/docker/stop.sh` |
| **Setup / Validate Only** | `.\scripts\docker\setup.ps1` | `./scripts/docker/setup.sh` |

---

## 5. Configuration Overrides & Port Changes

Override defaults cleanly in `.env.docker` before running `start`:
- **Change host port:** Update `APP_PORT=8089` and include `http://localhost:8089,http://127.0.0.1:8089` in `CORS_ALLOWED_ORIGINS`.
- **Bind interface:** Default `APP_BIND_ADDRESS=127.0.0.1` restricts access to the local machine. Only bind to another interface on a trusted private network after adding matching entries to `CORS_ALLOWED_ORIGINS`.
- Do **not** publish internal `postgres`, `backend`, `ai-service`, or `simulator-worker` ports to the host.

---

## 6. Database Persistence, Backup & Restore

- PostgreSQL data is stored in named Docker volume `somnisense_postgres_data` (`postgres-data` in `compose.yaml`, mounted at `/var/lib/postgresql` for PostgreSQL 19).
- Routine `.\scripts\docker\stop.ps1` / `./scripts/docker/stop.sh` runs `docker compose down` **without `-v`**, preserving all tables (`V1`–`V8`), users, patients, sessions, readings, and predictions.
- **DATA DELETION WARNING:** Running `docker compose down -v` or `docker volume rm somnisense_postgres_data` **permanently deletes all stored database data**!

### Backup (While Stack or Postgres Container Is Running)
```bash
docker compose --env-file .env.docker exec -T postgres \
  pg_dump -U postgres -d somnisense_db -Fc > somnisense_backup_$(date +%Y%m%d).dump
```

### Restore (Into an Active Postgres Container)
```bash
docker compose --env-file .env.docker exec -T postgres \
  pg_restore -U postgres -d somnisense_db --clean --if-exists < somnisense_backup_20261129.dump
```
*(After replacing `.env.docker` cleanly alongside a restored backup, restart `backend` so Flyway & JPA validate the restored schema.)*
