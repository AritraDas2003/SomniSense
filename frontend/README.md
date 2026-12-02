# SomniSense frontend

Staff-facing screens for SomniSense, an educational sleep-monitoring prototype. It is not a medical device and model output is not a diagnosis.

**Sign in → dashboard / patients → add patient → assign device → live patient monitoring**

## Run with the real system (default)

Without any settings the app uses the real backend at `http://localhost:8081/api/v1` (the address Docker Compose publishes): real sign-in, database, simulator and model. If you start the backend natively on Spring's default port, create `frontend/.env.local` with `VITE_API_BASE_URL=http://localhost:8080/api/v1`.

Start these first, each in its own terminal:

| Service | Folder | Port | Needs these environment variables |
| --- | --- | --- | --- |
| AI service | `ai-service` | 8090 | `AI_SERVICE_API_KEY` |
| Simulator | `simulator-worker` | 8095 | `SIM_WORKER_INTERNAL_KEY`, `INGESTION_API_KEY`, `BACKEND_BASE_URL` |
| Backend | `backend` | 8080 | set in `backend/.env` (copy `backend/.env.example`) |

- Shared keys need at least 32 characters, and each key must have the **same value** in every service that uses it.
- The two Python services do **not** read a `.env` file: set their variables in the terminal before starting them. See their READMEs for the commands.
- The first admin account is created from the `SOMNISENSE_ADMIN_*` values in `backend/.env`.

Then start the frontend:

```sh
npm install
npm run dev
```

Open `http://localhost:5173`. Use `localhost`, not `127.0.0.1`, so the sign-in cookie works.

To see live data: add a **Simulated** patient, register and assign a simulated device, open the patient, then **Start monitoring session** and **Start simulator**. The first model result appears after about a minute.

The patient screen checks for new data every 2 seconds (polling, no WebSocket).

## Mock mode (screens only, fake data)

For UI work without a backend, create `.env.local` with:

```env
VITE_USE_MOCK_API=true
```

A **MOCK DATA** label appears in the top bar. Demo sign-in accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@somnisense.local` | `SomniDemo123!` |
| Operator | `operator@somnisense.local` | `SomniDemo123!` |

These are local mock credentials only. Mock data is held in memory, resets on reload, and is not live telemetry. Session and simulator controls are not available in mock mode.

Do not put secrets in Vite environment variables.

## Validation

```sh
npm test
npm run build
npm run lint
```

Tests, build and lint are expected to succeed.

## Current scope

Implemented: sign-in and session-expiry handling, dashboard, patient list/registration/profile, device inventory, registration, details and assignment, session history and details, Manage Staff (Admin only), and the patient monitoring workspace (live vitals, trends, model windows, session and simulator controls).

Not implemented yet: password change screen, alert/event review (including saving "reviewed"), and reports. Saving reviews and reports need backend support first. The frontend never connects directly to PostgreSQL or to the Python services.
