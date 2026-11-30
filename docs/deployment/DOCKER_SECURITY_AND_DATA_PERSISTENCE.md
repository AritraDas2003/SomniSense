# SOMNISENSE — Docker Security & Data Persistence Policy

**Deployment Classification:** Local academic development and demonstration environment (NOT a production clinical deployment).

---

## 1. Secret Generation & Handling

- Secrets (`POSTGRES_PASSWORD`, `SOMNISENSE_ADMIN_PASSWORD`, `INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`) are generated locally by `scripts/docker/setup.ps1` or `setup.sh` using OS CSPRNG APIs (`RandomNumberGenerator` on Windows, `openssl rand` / `/dev/urandom` on POSIX).
- All internal API keys use **256-bit (64 hex character)** distinct values (well above the 32-character backend/Python minimum).
- `.env.docker` is explicitly ignored by root `.gitignore` (`git check-ignore -v .env.docker` -> exit `0`) and excluded by every `.dockerignore` so secrets are never committed or baked into image layers.
- Frontend assets (`frontend/Dockerfile`) compile with `VITE_API_BASE_URL=/api/v1` and `VITE_USE_MOCK_API=false`, embedding **zero** backend credentials, mock passwords, or internal ports.

> **Security Honest Notice:** Supplying secrets via `.env.docker` and container environment variables is appropriate for local academic use, **not** production clinical security. Any authorised user/admin with Docker socket access can run `docker inspect` to view container environment variables. Public, hospital, or institutional deployments must add TLS termination (reverse proxy/HTTPS with `SESSION_COOKIE_SECURE=true`), a dedicated secrets manager (e.g., Vault / cloud KMS), strict network firewalling, audit retention, and clinical regulatory controls.

---

## 2. Container & Network Hardening

- **Loopback-only exposure:** Only `127.0.0.1:${APP_PORT:-8088}` maps to Nginx (`frontend:8080`). `backend`, `ai-service`, `simulator-worker`, and `postgres` publish **no host ports** and communicate solely over isolated bridge network `somnisense-net`.
- **Nginx internal path guard:** `location ^~ /internal/` returns `404` so `/internal/ai/*` and `/internal/sim/*` routes cannot be proxied externally.
- **Non-root execution:** `frontend` runs as UID `101` (`nginx-unprivileged`), `backend` runs as non-root `somnisense`, and `ai-service` / `simulator-worker` run as non-root `somnisense`.
- **Privilege bounds:** Zero privileged containers, zero Docker socket mounts, zero `host` network mode, `no-new-privileges:true` across all 5 services, `cap_drop: ["ALL"]` on all application services, and bounded JSON log rotation (`10m` × `5` files).
- **Minimal build contexts:** All `.dockerignore` files exclude `.venv/`, `node_modules/`, `target/`, `dist/`, `src/test/`, `tests/`, `.env*`, and `datasets/` (no raw PSG recordings inside images), while explicitly preserving `ai-service/artifacts/model_c/`.

---

## 3. PostgreSQL Data Persistence Lifecycle

- Volume `postgres-data` (`somnisense_postgres_data`) mounts at `/var/lib/postgresql` (matching `postgres:19.0-alpine3.23`, where `PGDATA=/var/lib/postgresql/19/docker`).
- Normal shutdown (`stop.ps1` / `stop.sh` -> `docker compose down`) stops containers while **keeping** `somnisense_postgres_data` intact.
- Setup scripts (`setup.ps1` / `setup.sh`) check `docker volume ls --filter name=somnisense_postgres_data` when `.env.docker` is absent and **abort safely** rather than generating mismatched DB credentials.
- Never run `docker compose down -v` during normal operation; `-v` destroys all persisted clinical/demo data.
