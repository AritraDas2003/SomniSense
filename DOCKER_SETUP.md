# SomniSense Docker development setup

This Compose stack runs PostgreSQL, the Spring Boot API, the React/Vite frontend,
the Model C FastAPI service, and the simulator worker on a dedicated Docker
network. The browser calls Spring Boot only; Python services call no database
and do not call each other.

## Start the application

Install and start Docker Desktop, then open PowerShell in the repository root.
The Compose file has local-only development defaults, so the first run works
without an `.env` file:

```powershell
docker compose up --build
```

For customized local values, copy the example and edit it before starting:

```powershell
Copy-Item .env.example .env
```

Later starts can use:

```powershell
docker compose up
```

Open the frontend at <http://localhost:5173>. It uses the browser-accessible
API URL `http://localhost:8081/api/v1`; Docker-only service names are used only
for container-to-container calls.

## Configuration

The root `.env.example` documents the variables used by the existing services.
For local development, the example values work as-is. Before sharing a
development environment, replace the local database password, first-admin
password, and all three shared keys with private values:

- `DB_PASSWORD` is used by PostgreSQL and Spring Boot.
- `SOMNISENSE_ADMIN_USERNAME`, `SOMNISENSE_ADMIN_EMAIL`, and
  `SOMNISENSE_ADMIN_PASSWORD` seed the first administrator only if no users
  exist. The password must be 12–72 characters.
- `INGESTION_API_KEY` must match between Spring Boot and the simulator worker.
- `AI_SERVICE_API_KEY` must match between Spring Boot and the AI service.
- `SIM_WORKER_INTERNAL_KEY` must match between Spring Boot and the simulator.
- `CORS_ALLOWED_ORIGINS` must contain the frontend browser origin. The defaults
  support `localhost:5173` and `127.0.0.1:5173`.

The defaults bind the frontend and backend to `localhost` only. AI and simulator
ports are also bound to localhost for optional debugging; PostgreSQL has no
host-published port. Internal container URLs are `db:5432`,
`ai-service:8090`, `simulator-worker:8095`, and `backend:8080`.

## Development workflow

- Frontend edits under `frontend/src` are served with Vite hot reload. Its
  dependencies stay in the image rather than using host `node_modules`.
- AI and simulator Python application files are mounted read-only and Uvicorn
  reloads changes. Their dependencies and the frozen model remain in the image.
- For backend source or Maven dependency changes, start Compose in watch mode
  to rebuild only the backend image when those files change:

  ```powershell
  docker compose watch
  ```

  This command starts the stack if needed and watches `backend/src` and
  `backend/pom.xml`.
- If `frontend/package.json` or `frontend/package-lock.json` changes, rebuild
  that service with `docker compose up --build frontend`.

## Health, logs, and shutdown

```powershell
docker compose ps
docker compose logs -f backend
docker compose down
```

PostgreSQL data persists in the named `postgres_data` volume when containers are
stopped or recreated. `docker compose down -v` permanently removes that volume
and its database contents; use it only when you intend to reset local data.

The backend runs the existing Flyway migrations and keeps Hibernate schema
validation enabled. The AI image includes the existing `model_c_pipeline.joblib`,
feature schema, and inference wrapper; the application's startup checksum and
predictor checks remain authoritative.

This configuration is for local development, not production deployment.
