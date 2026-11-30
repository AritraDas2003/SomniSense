# SOMNISENSE — Operations & Health Monitoring Guide

**Deployment Entry Point:** `http://localhost:8088` (`127.0.0.1:8088` → Nginx `frontend:8080`)  

---

## 1. Daily Operational Command Reference

| Operation | Windows PowerShell | Linux / macOS / Direct Compose |
| --- | --- | --- |
| **Setup & validate env only** | `.\scripts\docker\setup.ps1` | `./scripts/docker/setup.sh` |
| **Build & start full stack** | `.\scripts\docker\start.ps1` | `./scripts/docker/start.sh` |
| **Start without rebuilding** | `.\scripts\docker\start.ps1 -NoBuild` | `./scripts/docker/start.sh --no-build` |
| **Container status & ports** | `.\scripts\docker\status.ps1` | `docker compose --env-file .env.docker ps -a` |
| **Verify all 5 health probes + API** | `.\scripts\docker\health-check.ps1` | `docker compose --env-file .env.docker ps` + `curl -fsS http://localhost:8088/api/v1/health` |
| **View all service logs** | `.\scripts\docker\logs.ps1` | `docker compose --env-file .env.docker logs --tail=150` |
| **Filter one service's logs** | `.\scripts\docker\logs.ps1 backend` | `docker compose --env-file .env.docker logs --tail=150 backend` |
| **Read-only system diagnostic** | `.\scripts\docker\doctor.ps1` | Inspect via `docker ps`, `docker inspect`, `psql`, and `git status --short` |
| **Create verified DB backup** | `.\scripts\docker\backup.ps1` | `./scripts/docker/backup.sh` |
| **Safe stop (preserves DB volume)** | `.\scripts\docker\stop.ps1` | `./scripts/docker/stop.sh` |
| **Inspect named DB volume** | `docker volume inspect somnisense_postgres_data` | `docker volume inspect somnisense_postgres_data` |

---

## 2. Five Layers of Health (Why "Container Running" Is Insufficient)

Operators must distinguish five progressively deeper health states:

1. **Container Running (`State.Status == running`):** Only shows PID 1 has not exited; PostgreSQL during recovery or Spring Boot during startup may still refuse connections.
2. **Container Healthy (`State.Health.Status == healthy`):** Docker's `HEALTHCHECK` passed:
   - `postgres`: `pg_isready` succeeds
   - `ai-service`: `GET /internal/ai/ready` confirms `ModelCEngine` + frozen SHA-256 + `AI_SERVICE_API_KEY` loaded
   - `simulator-worker`: `GET /internal/sim/ready` confirms both simulator/ingestion keys configured
   - `backend`: `GET /api/v1/health` returns `"UP"` after Flyway `V1`–`V8` and JPA schema validation
   - `frontend`: Nginx responds `200 ok` on `/healthz`
3. **Application API Healthy:** Nginx reverse proxy reaches `http://backend:8080/api/v1/health` across `somnisense-net` and returns HTTP `200 {"status":"UP"}`.
4. **Database Connectivity Healthy:** `psql` executes queries cleanly and `flyway_schema_history` shows 8 rows (`success = true`).
5. **Monitoring Workflow Healthy:** End-to-end authentication + CSRF + simulator ingestion + 60s Model C evaluation + SQE `phase3b_sqe:1.0.1` + UI polling behave normally on `http://localhost:8088`.

---

## 3. Verifying Persistence Across Ordinary Restarts

1. Record counts via `.\scripts\docker\doctor.ps1`:
   `SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM patients) AS patients, (SELECT count(*) FROM monitoring_sessions) AS sessions, (SELECT count(*) FROM sensor_readings) AS readings, (SELECT count(*) FROM predictions) AS predictions;`
2. Stop cleanly: `.\scripts\docker\stop.ps1` (runs `docker compose down` **never** `-v`).
3. Restart cleanly: `.\scripts\docker\start.ps1 -NoBuild`.
4. Re-run `.\scripts\docker\doctor.ps1` and confirm counts match with zero Flyway errors.
