# SomniSense frontend

Staff-facing screens for SomniSense, an educational, simulator-first sleep-monitoring prototype. It is not a medical device and model output is not a diagnosis.

**Sign in → dashboard / patients → add patient → assign device → live patient monitoring**

## Run with the real system (default)

Without any `.env.local` override, the app connects to the Spring Boot backend at `http://localhost:8080/api/v1` (`useMockApi` is `false` unless `VITE_USE_MOCK_API=true` is explicitly set).

Start the supporting services first, each in its own terminal:

| Service | Folder | Port | Required environment variables |
| --- | --- | --- | --- |
| AI service | `ai-service` | 8090 | `AI_SERVICE_API_KEY` |
| Simulator | `simulator-worker` | 8095 | `SIM_WORKER_INTERNAL_KEY`, `INGESTION_API_KEY`, `BACKEND_BASE_URL` |
| Backend | `backend` | 8080 | Configured in `backend/.env` (from `backend/.env.example`) |

- Shared keys require at least 32 characters and must match across every service that shares them.
- The two Python services do **not** read `backend/.env` automatically; export or pass their required variables in their respective shells.
- The first admin account is seeded from `SOMNISENSE_ADMIN_*` in `backend/.env` when the `users` table is empty.

Then start the frontend:

```sh
npm install
npm run dev
```

Open `http://localhost:5173`. Use `localhost` (not `127.0.0.1`) so `SameSite=Lax` session cookies and `XSRF-TOKEN` work cleanly with `http://localhost:8080`.

To see live data: add a **Simulated** patient, register and assign a simulated device, open the patient record, then click **Start monitoring session** and **Start simulator**. Readings stream at 1 Hz and the first 60-second Model C + SQE v1.0.1 evaluation appears after ~65 seconds. The patient workspace polls every 2 seconds (with a 180-second overlap window matching Phase 3A.2 bounded backfill) when the browser tab is visible.

## Mock mode (offline screen development)

For UI development without a running backend, create `.env.local` with:

```env
VITE_USE_MOCK_API=true
```

A **MOCK DATA** badge appears in the top bar. Demo credentials in mock mode:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@somnisense.local` | `SomniDemo123!` |
| Operator | `operator@somnisense.local` | `SomniDemo123!` |

Mock data is in-memory only and session/simulator controls are disabled in mock mode. Production builds exclude mock credentials when `VITE_USE_MOCK_API` is not `'true'`.

Never store API keys or secrets in `VITE_*` variables.

## Validation

```sh
npm test
npm run lint
npm run build
```

All three checks (`15` Vitest unit tests, `eslint .` with `0` errors, and `vite build`) pass on the integrated workspace.

## Current scope

Implemented: cookie/CSRF authentication and session-expiry handling, dashboard overview, patient search/filter/creation, device inventory/assignment, live multi-tab patient monitoring workspace (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), Phase 3B/3C SQE v1.0.1 status & reason-code display, uncalibrated model score safeguards, simulator controls & step/generation diagnostics, and light/dark theme toggle.

Out of scope / not yet implemented: staff user-management UI, self-service password reset, persistent clinician review sign-off (requires coordinated DB migration), reporting/export, WebSockets/SSE, and physical BLE hardware integration. The frontend communicates exclusively with the Spring Boot REST API (`/api/v1/*`) and never directly accesses PostgreSQL, `ai-service`, or `simulator-worker`.
