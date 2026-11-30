# SOMNISENSE — Phase 4.3 Security & Persistence Audit Report

**Date:** 2026-11-29  
**Phase:** 4.3 (Container Security, Secret Isolation & Database Persistence Design)

---

## 1. Secret & Credential Isolation Matrix

| Check | Design Control Implemented | Static Verification Status |
| --- | --- | --- |
| **Root `.env.docker` excluded from Git** | Added explicit `.env.docker` + `!.env.docker.example` rules to `.gitignore` | **VERIFIED** (`git check-ignore -v .env.docker` exits `0`) |
| **Secrets excluded from image build contexts** | Every service `.dockerignore` excludes `.env`, `.env.*`, `.env.docker` | **VERIFIED** |
| **Cryptographic key generation** | `setup.ps1` & `setup.sh` generate distinct `48`-char DB password (`24` bytes), `20`-char admin password, and three distinct `64`-char (`256`-bit) service keys (`INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`) | **VERIFIED** |
| **No raw datasets or virtualenvs in images** | Root datasets excluded (outside build contexts); `.venv/`, `venv/`, `tests/`, `src/test/`, `node_modules/`, `target/`, `dist/` excluded in service `.dockerignore` files | **VERIFIED** |
| **Model C artifacts preserved in AI context** | `ai-service/.dockerignore` keeps `!artifacts/model_c/` and `ai-service/Dockerfile` fails build unless all 5 Model C files exist | **VERIFIED** |
| **Existing DB volume credential safety** | `setup.ps1` & `setup.sh` check `docker volume ls -q --filter name=somnisense_postgres_data` when `.env.docker` is missing and refuse to regenerate mismatched passwords | **VERIFIED** |

---

## 2. Network Exposure & Container Privilege Posture

- **Published Host Ports:** Only `frontend` publishes `${APP_BIND_ADDRESS:-127.0.0.1}:${APP_PORT:-8088}:8080`. Zero host ports published for `postgres` (`5432`), `backend` (`8080`), `ai-service` (`8090`), or `simulator-worker` (`8095`). Host Apache `8080` and host PostgreSQL `5432` remain conflict-free.
- **Nginx Reverse Proxy Security:** Blocks `location ^~ /internal/` with HTTP `404`; forwards `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`, and `Set-Cookie` to `http://backend:8080`, preserving `SameSite=Lax` cookie sessions and `XSRF-TOKEN` / `X-XSRF-TOKEN` CSRF enforcement on `http://localhost:8088`.
- **Least Privilege:** Zero `privileged: true` containers, zero Docker socket mounts, zero `network_mode: host`, `no-new-privileges:true` on all 5 services, `cap_drop: ["ALL"]` on all 4 application services, and non-root runtime users (`101` on `frontend`, `somnisense` on `backend`, `ai-service`, `simulator-worker`).

---

## 3. Persistence Verification Status

- Named volume `somnisense_postgres_data` (`postgres-data` in `compose.yaml`) mounts `/var/lib/postgresql/data`; routine shutdown (`stop.ps1` / `stop.sh`) runs `docker compose down` without `-v`.
- **Live runtime persistence test (`up -> seed data -> down -> up -> query`)**: **NOT EXECUTED** on this machine (Docker Engine unavailable); documented cleanly for first Docker-enabled run.
