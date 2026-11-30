# SomniSense: System Status, Integrated Setup & Verification Evidence

**Last verified:** 29 November 2026 (Phase 4.2B Controlled Integration)  
**Baseline:** `stage4/continuous-monitoring-simulator` (`63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`) + Phase 3A–4.2B local implementation  

SomniSense is an **educational, simulator-first** sleep-monitoring software prototype. It is **not a medical device**, Model C predictions are **not a diagnosis**, and model confidence scores are **not calibrated probabilities**. No clinical trial or real-patient hardware validation has been performed.

---

## 1. Architecture Summary

```text
Simulator worker (:8095) / Physical Replay Adapter
   |  POST /api/v1/ingestion/readings   (X-Ingestion-Key)
   v
Spring Boot backend (:8080) <----> PostgreSQL (Flyway V1-V8)
   |  every 2 s: checks complete 60 s windows (10 s stride) + 180 s bounded backfill
   |  calls AI service (X-Internal-AI-Key) -> persists predictions + SQE v1.0.1 metadata
   v
AI service (:8090) — Frozen Model C (phase7_model_c:1.0.0) + SQE v1.0.1 (v1.0.0 legacy fallback)

React frontend (:5173)  --- 2 s visibility-aware polling (180 s overlap) --->  :8080/api/v1/*
```

- **Communication model:** Standard REST polling (`2s` when active and tab visible; no WebSocket or Server-Sent Events). Polling pauses when tabs are hidden and stops on session end/cancel or session expiration (`401`).
- **Live API by default:** `frontend/src/services/api/apiConfig.js` connects to Spring Boot unless `VITE_USE_MOCK_API=true` is explicitly set. The browser never accesses PostgreSQL, `ai-service` (`:8090`), or `simulator-worker` (`:8095`) directly.
- **Database schema (`V1`–`V8`):** `users`, `patients`, `patient_contacts`, `patient_medical_details`, `devices`, `device_assignments`, `monitoring_sessions`, `sensor_readings`, `predictions` (with V7 `revision`/`backfill_count` + V8 SQE columns), `audit_logs`, `simulation_runs`, `inference_window_jobs`.

---

## 2. Integrated Capabilities & Safeguards

| Layer | Technology | Current Verified Scope |
| --- | --- | --- |
| **Backend** | Java 21, Spring Boot 4.2, PostgreSQL, Flyway (`V1`–`V8`) | Session cookie auth (`SameSite=Lax`, `HttpOnly`), CSRF (`XSRF-TOKEN` / `X-XSRF-TOKEN`), `ADMIN` / `OPERATOR` RBAC, patients, devices, assignments, sessions, idempotent ingestion, bounded `180s` late-data backfill, prediction & SQE persistence, simulator fencing control, consolidated dashboard summary |
| **AI Service** | Python 3.14, FastAPI, scikit-learn | Frozen 16-feature Model C (`phase7_model_c:1.0.0`, `0.50` classification threshold; `NORMAL` / `APNEA_EVENT`) gated by Sensor Quality Engine (`phase3b_sqe:1.0.1` active, `phase3b_sqe:1.0.0` preserved) |
| **Simulator Worker** | Python, FastAPI | `normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea` scenarios, quality presets, fenced `start` / `pause` / `resume` / `stop` (`workerGeneration`, `lastStep`) |
| **React Frontend** | React 19, Vite 8, Recharts | Login, Dashboard overview, Patient list & registration, Device inventory & assignment, modular Live Patient Monitoring Workspace (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), SQE status badges & translated reason codes, uncalibrated score & sub-threshold `<0.50` rounding guard, light/dark theme toggle |

### Simulated vs Physical Telemetry Distinction
- Patients and devices carry explicit `sourceType` (`SIMULATED` vs `PHYSICAL`), shown consistently in header pills, banners, and chart tooltips.
- Simulated streams come from the software generator (`simulator-worker`). Phase 3E validated deterministic offline/replayed physical payloads through `/api/v1/ingestion/readings`, **not** live BLE or wearable hardware.

### Known Scope Boundaries
- Clinician review persistence (`Mark as reviewed`) is intentionally absent until a coordinated schema migration is approved.
- Staff user-management UI, self-service password change UI, patient/device detail edit UI, dedicated session-history page, downloadable clinical reports, Docker Compose, WebSockets/SSE, and BLE device drivers are deferred to later milestones.
- Unconfigured `Devices` navigation via `Assign device` does not yet preselect `?patientId=`.

---

## 3. Local Development Setup (Windows PowerShell)

### 3.1 Prerequisites
- **JDK:** 21
- **PostgreSQL:** 18 or 19
- **Python:** 3.12+ (validated with 3.14.10 virtual environment)
- **Node.js & npm:** Node 20.19+ / 22.12+ (validated with Node 26.13.1, npm 11.20.0)

### 3.2 Database & Backend Environment
Create `somnisense_db` and `somnisense_test_db` in PostgreSQL (Flyway manages all tables `V1`–`V8` on startup). Copy `backend\.env.example` to `backend\.env` and populate strong random 32+ character secrets (`python -c "import secrets; print(secrets.token_hex(32))"`):

| Variable | Purpose | Must Match In |
| --- | --- | --- |
| `DB_URL`, `DB_USERNAME`, `DB_PASSWORD` | PostgreSQL connection | Local DB |
| `SOMNISENSE_ADMIN_USERNAME`, `SOMNISENSE_ADMIN_EMAIL`, `SOMNISENSE_ADMIN_PASSWORD` | Initial admin bootstrap (only when `users` is empty) | Initial login |
| `INGESTION_API_KEY` | Device/simulator ingestion key | `simulator-worker` |
| `AI_SERVICE_API_KEY` | Backend-to-AI internal key | `ai-service` |
| `SIM_WORKER_INTERNAL_KEY` | Backend-to-simulator lifecycle key | `simulator-worker` |

*(Optional `frontend\.env.local`: only set `VITE_API_BASE_URL` if non-default, or `VITE_USE_MOCK_API=true` for backend-free mock UI work. Never commit `.env` files or secrets.)*

### 3.3 Start the 4 Services (Order Matters)

**Terminal 1 — AI service (`:8090`):**
```powershell
Get-Content backend\.env | Where-Object { $_ -match '^AI_SERVICE_API_KEY=' } | ForEach-Object { $n, $v = $_ -split '=', 2; Set-Item "env:$n" $v.Trim() }
ai-service\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir ai-service --host 127.0.0.1 --port 8090
```

**Terminal 2 — Simulator worker (`:8095`):**
```powershell
Get-Content backend\.env | Where-Object { $_ -match '^(INGESTION_API_KEY|SIM_WORKER_INTERNAL_KEY)=' } | ForEach-Object { $n, $v = $_ -split '=', 2; Set-Item "env:$n" $v.Trim() }
$env:BACKEND_BASE_URL = 'http://127.0.0.1:8080'
cd simulator-worker
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8095
```

**Terminal 3 — Spring Boot backend (`:8080`):**
```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

**Terminal 4 — React frontend (`:5173`):**
```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173` (use `localhost`, not `127.0.0.1`, so `SameSite=Lax` cookies align across ports).

---

## 4. Verified Test Suite Results (29 November 2026, Phase 4.2B)

| Suite | Command | Verified Result | Notes / Environment |
| --- | --- | --- | --- |
| **Backend (Java 21)** | `powershell -ExecutionPolicy Bypass -File scripts/qa/phase4_1/run_phase4_1_backend_tests.ps1` | **222 / 222 passed** (`0` failures, `0` skipped) | Ephemeral `%TEMP%` PostgreSQL 19 cluster on random loopback port (`V1`–`V8` Flyway) |
| **AI Service (Python)** | `pytest ai-service/tests -q` | **22 / 22 passed** | Model C v1.0.0 hash & parity + SQE v1.0.1 & v1.0.0 tests |
| **Simulator Worker** | `Push-Location simulator-worker; pytest tests -q` | **10 / 10 passed** | Scenarios, presets, lifecycle & worker fencing |
| **Phase 3D Offline** | `pytest scripts/qa/phase3d -q` | **10 / 10 passed** | UCDDB / MESA offline validation harness regression |
| **Phase 3E Replay Unit** | `pytest scripts/qa/phase3e/test_phase3e_adapter_and_replay.py -q` | **3 / 3 passed** | Sensor adapter & bounded replay contract tests |
| **Frontend Unit (`vitest`)** | `Push-Location frontend; npm test` | **15 / 15 passed** (`5` test files) | `jsdom` with mocked HTTP/Recharts; includes SQE, boundary `<0.50` scores, `180s` poll overlap, simulator diagnostics |
| **Frontend Lint (`eslint`)** | `Push-Location frontend; npm run lint` | **0 errors, 0 warnings** | Clean across all source and test files |
| **Frontend Production Build** | `Push-Location frontend; npm run build` | **Passed** (`vite build`, `764ms`) | Live API default verified; `0` mock passwords or internal URLs/keys in `dist/` |
| **Live Full-Stack Chromium E2E** | Isolated 4-service stack (`ephemeral PG 19` + `:8090` + `:8095` + `:8081` + `localhost:5173`) | **11 / 11 check groups passed** (`0` runtime JS/page/5xx errors) | Verified auth/CSRF/RBAC, light/dark themes, live `severe_osa` stream + `gen #2` pause/resume + `phase3b_sqe:1.0.1` `TRUSTWORTHY (SpO2: VALID, HR: VALID)` window + `Model score (uncalibrated)` + Desktop/Tablet/Mobile `0` overflow + poll stop on session end |
