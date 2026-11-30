# SOMNISENSE — Docker Troubleshooting Guide

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| **`Docker CLI not found` / `Docker daemon not running`** | Docker Desktop (Windows/macOS) or Docker Engine (`dockerd`) is not installed or stopped | Install/start Docker Desktop (Linux container mode) and verify `docker info` succeeds |
| **`Host port 8088 is already in use`** | Another local process is bound to `8088` | Do **not** stop protected host services (`8080`/`5432`); set a free `APP_PORT` and matching `CORS_ALLOWED_ORIGINS` in `.env.docker` |
| **`Existing PostgreSQL volume ... found while .env.docker is missing`** | Someone deleted `.env.docker` while `somnisense_postgres_data` already holds an initialized database | Restore the original `.env.docker` backup with matching `POSTGRES_PASSWORD`. Only remove the volume explicitly (`docker volume rm somnisense_postgres_data`) if intentionally discarding old data |
| **`Missing frozen Model C artifact` during `ai-service` build** | Missing file under `ai-service/artifacts/model_c/` or edited `.dockerignore` | Verify all 5 frozen artifacts (`feature_schema.json`, `inference.py`, `model_c_pipeline.joblib`, `model_manifest.json`, `model_metadata.json`) exist and `ai-service/.dockerignore` keeps `!artifacts/model_c/` |
| **`backend` exits with Flyway or DB auth failure** | `POSTGRES_PASSWORD` changed in `.env.docker` after volume initialization, or corrupted migration checksum | Verify `DB_PASSWORD == POSTGRES_PASSWORD`; check `.\scripts\docker\logs.ps1 backend` |
| **Login succeeds then immediately 401 / CSRF 403** | Accessed via wrong host/origin mismatch or missing `CORS_ALLOWED_ORIGINS` entry | Browse `http://localhost:8088` (matching `CORS_ALLOWED_ORIGINS` & `SameSite=Lax`); verify Nginx passes `Host`, `X-Forwarded-Proto`, and `Set-Cookie` |
| **Readings stay empty after clicking Start simulator** | `INGESTION_API_KEY` mismatch or `SIM_INGESTION_BASE_URL` not pointing to `http://backend:8080` | Confirm `.env.docker` keys match and `.\scripts\docker\logs.ps1 simulator-worker` shows successful `POST /api/v1/ingestion/readings` |
| **AI predictions never appear after 65s** | `ai-service` unhealthy or `AI_SERVICE_API_KEY` mismatch | Check `.\scripts\docker\health-check.ps1` and `.\scripts\docker\logs.ps1 ai-service` |
| **`setup.sh` permission denied on Linux/macOS** | File execute bit missing or CRLF conversion | Run `chmod +x scripts/docker/*.sh`; ensure LF line endings (`git config core.autocrlf`) |
