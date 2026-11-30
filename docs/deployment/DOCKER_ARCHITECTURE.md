# SOMNISENSE — Docker Architecture Reference

**Compose File:** [compose.yaml](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/compose.yaml)  
**Project Name:** `${COMPOSE_PROJECT_NAME:-somnisense}`

---

## 1. Five-Service Topology & Internal DNS

All containers join one user-defined bridge network (`somnisense-net`) and resolve dependencies strictly by Compose service name. Only `frontend` publishes a host loopback port (`127.0.0.1:8088 -> 8080`).

```text
Browser (http://localhost:8088)
   |
   v  [127.0.0.1:${APP_PORT:-8088} -> 8080]
frontend  (nginxinc/nginx-unprivileged:1.28-alpine, UID 101)
   |  GET /*      -> /usr/share/nginx/html (React SPA + assets)
   |  /api/*      -> http://backend:8080/api/*
   |  /internal/* -> 404 (blocked at proxy)
   v
backend   (eclipse-temurin:21-jre-alpine, non-root `somnisense`)
   |---> postgres:5432          (postgres:19.0-alpine3.23, Flyway V1-V8, volume postgres-data)
   |---> ai-service:8090        (python:3.14-slim-trixie, Model C v1.0.0 + SQE v1.0.1, X-Internal-AI-Key)
   +---> simulator-worker:8095  (python:3.14-slim-trixie, S1-S3 scenarios, X-Internal-Sim-Key)
             |
             +---> http://backend:8080/api/v1/ingestion/readings (X-Ingestion-Key)
```

---

## 2. Service Specifications & Multi-Stage Builds

| Service | Build Context & Stages | Base Image Tags (Multi-Arch `amd64`/`arm64`) | Runtime User | Internal Port | Host Port | Health Check Endpoint / Probe |
| --- | --- | --- | --- | --- | --- | --- |
| **frontend** | `./frontend` (`node:24-alpine` -> `nginx`) | `node:24-alpine` -> `nginxinc/nginx-unprivileged:1.28-alpine` | `101` (`nginx`) | `8080` | `127.0.0.1:8088` | `wget -qO- http://127.0.0.1:8080/healthz` |
| **backend** | `./backend` (`21-jdk-alpine` Maven -> `21-jre-alpine`) | `eclipse-temurin:21-jdk-alpine` -> `eclipse-temurin:21-jre-alpine` | `somnisense` | `8080` | None | `wget -qO- http://127.0.0.1:8080/api/v1/health` (`"UP"`) |
| **ai-service** | `./ai-service` (`3.14-slim-trixie` venv -> runtime + artifacts) | `python:3.14-slim-trixie` | `somnisense` | `8090` | None | Python `urllib` -> `http://127.0.0.1:8090/internal/ai/ready` |
| **simulator-worker** | `./simulator-worker` (`3.14-slim-trixie` venv -> runtime) | `python:3.14-slim-trixie` | `somnisense` | `8095` | None | Python `urllib` -> `http://127.0.0.1:8095/internal/sim/ready` |
| **postgres** | Official image | `postgres:19.0-alpine3.23` | `postgres` (upstream) | `5432` | None | `pg_isready -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"` |

---

## 3. Startup Dependency Graph (`service_healthy`)

1. `postgres`, `ai-service`, and `simulator-worker` start in parallel.
2. `backend` waits on `postgres`, `ai-service`, and `simulator-worker` all reaching `healthy` (`condition: service_healthy`).
3. `frontend` waits on `backend` reaching `healthy` before Nginx serves traffic cleanly.

---

## 4. Environment Configuration Contract

All service URLs and security settings align directly with existing `application.properties`, `ai-service/app/config.py`, `simulator-worker/app/config.py`, and Vite build args:
- **Frontend (`vite build`):** `VITE_API_BASE_URL=/api/v1`, `VITE_USE_MOCK_API=false` (relative same-origin Nginx path).
- **Backend:** Reads `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `INGESTION_API_KEY`, `AI_SERVICE_BASE_URL`, `AI_SERVICE_API_KEY`, `SIM_WORKER_BASE_URL`, `SIM_WORKER_INTERNAL_KEY`, `SIM_INGESTION_BASE_URL`, `CORS_ALLOWED_ORIGINS`, `SOMNISENSE_ADMIN_*`.
- **AI Service:** Reads `AI_SERVICE_API_KEY`, `AI_SERVICE_HOST=0.0.0.0`, `AI_SERVICE_PORT=8090`.
- **Simulator Worker:** Reads `SIM_WORKER_INTERNAL_KEY`, `INGESTION_API_KEY`, `BACKEND_BASE_URL=http://backend:8080`, `SIM_WORKER_HOST=0.0.0.0`, `SIM_WORKER_PORT=8095`.
