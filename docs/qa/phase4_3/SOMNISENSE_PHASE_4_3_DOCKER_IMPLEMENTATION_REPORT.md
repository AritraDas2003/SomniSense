# SOMNISENSE — Phase 4.3 Docker Implementation Report

**Date:** 2026-11-29  
**Phase:** 4.3 (Complete Dockerisation & Cross-Platform Deployment)  
**Target Workspace:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` (`stage4/continuous-monitoring-simulator`, historical `HEAD` `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`)

---

## 1. Implementation Scope & Architectural Fit

Implemented a complete, zero-source-modification Docker Compose deployment wrapping the integrated Phase 4.2B SOMNISENSE stack (`React 19 / Vite 8` + `Spring Boot 4.2 / Java 21` + `PostgreSQL 19` + `AI Sidecar (Model C v1.0.0 + SQE v1.0.1)` + `Simulator Worker`):

- Zero edits to backend Java logic, AI inference logic, SQE thresholds, simulator scenarios, Flyway `V1`–`V8`, or frontend application behavior.
- Existing `CORS_ALLOWED_ORIGINS` (`application.properties:34` + `CorsConfig.java`) was already runtime-configurable, enabling `http://localhost:8088` + same-origin Nginx proxying (`/api/v1`) without backend code changes.

---

## 2. Files Implemented in Phase 4.3

| Category | File Path | Purpose |
| --- | --- | --- |
| **Orchestration** | `compose.yaml` | 5-service stack (`postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend`), bridge DNS, `service_healthy` gating, loopback `127.0.0.1:8088` binding, named DB volume, non-root & `no-new-privileges` hardening |
| **Environment** | `.env.docker.example`, `.gitignore` | Placeholder config template; `.env.docker` + `!.env.docker.example` Git ignore guards (`git check-ignore -v .env.docker` = exit `0`) |
| **Frontend Container** | `frontend/Dockerfile`, `frontend/.dockerignore`, `frontend/nginx.conf` | `node:24-alpine` build (`VITE_API_BASE_URL=/api/v1`, `VITE_USE_MOCK_API=false`) -> `nginxinc/nginx-unprivileged:1.28-alpine` (UID 101), SPA `try_files`, `/api/` proxy, `/internal/` 404 block, `/healthz` |
| **Backend Container** | `backend/Dockerfile`, `backend/.dockerignore` | `eclipse-temurin:21-jdk-alpine` Maven wrapper build -> `eclipse-temurin:21-jre-alpine` non-root `somnisense`, health check `/api/v1/health` |
| **AI Container** | `ai-service/Dockerfile`, `ai-service/.dockerignore` | `python:3.14-slim-trixie` venv builder + runtime, packages and verifies all 5 frozen Model C files (`fail-fast` build check), binds `0.0.0.0:8090`, health check `/internal/ai/ready` |
| **Simulator Container** | `simulator-worker/Dockerfile`, `simulator-worker/.dockerignore` | `python:3.14-slim-trixie` venv builder + runtime, binds `0.0.0.0:8095`, `BACKEND_BASE_URL=http://backend:8080`, health check `/internal/sim/ready` |
| **Windows Scripts** | `scripts/docker/{setup,start,stop,status,logs,health-check}.ps1` | CSPRNG secret generation, existing-volume safety guard, single-command build/start, safe stop without `-v`, log/status helpers |
| **Linux/macOS Scripts** | `scripts/docker/{setup,start,stop}.sh` | POSIX LF Bash automation (`openssl` / `/dev/urandom` secrets), matching safety and health checks |
| **Deployment Docs** | `docs/deployment/DOCKER_{SETUP_GUIDE,ARCHITECTURE,TROUBLESHOOTING,SECURITY_AND_DATA_PERSISTENCE}.md` | Setup, architecture, recovery, backup/restore, security boundaries |

---

## 3. Verified Registry Image Tags & Architectures (Docker Hub v2 API)

| Image & Explicit Tag | Verified `amd64` Digest (SHA-256 prefix) | Verified `arm64` Digest (SHA-256 prefix) |
| --- | --- | --- |
| `postgres:19.0-alpine3.23` | `sha256:e2f01ff50a8c...` | `sha256:86e412a767be...` |
| `eclipse-temurin:21-jdk-alpine` | `sha256:2537ea1d5dea...` | `sha256:67f76169faba...` |
| `eclipse-temurin:21-jre-alpine` | `sha256:c788d7d9ddc1...` | `sha256:506274bb45eb...` |
| `python:3.14-slim-trixie` | `sha256:080b4f1282ed...` | `sha256:4106fd2b23bc...` |
| `node:24-alpine` | `sha256:d8d97e479cdc...` | `sha256:f44b069ce4b5...` |
| `nginxinc/nginx-unprivileged:1.28-alpine` | `sha256:209331cfcaec...` | `sha256:e00b7e2763a0...` |
