# SomniSense: project status, local setup and test evidence

**Last updated:** 2 December 2026
**Code:** `stage4/continuous-monitoring-simulator` plus the frontend and the review and report features on `feature/live-monitoring-ui`

SomniSense is an **educational, simulator-first** sleep-monitoring prototype. It is **not a medical device**, and model output is **not a diagnosis**.

> **Before you start:** the new UI is on `feature/live-monitoring-ui`. If that branch is not on GitHub yet, ask its author to push it. `main` does not yet contain the AI service or the simulator.

> **Current status:** all screens in the frontend plan are built and tested against the real backend, AI service and simulator. The detailed, dated test results are in [docs/integration/runtime-validation-report.md](integration/runtime-validation-report.md). Where this page and that report differ, the report is newer.

---

## 1. Summary

| Question | Answer |
| --- | --- |
| Does the whole system run end to end? | Yes, on one Windows computer with a temporary database |
| Does it use real sign-in? | Yes: server session cookie plus CSRF protection |
| Does the frontend use fake data? | Not by default. Mock mode must be switched on explicitly |
| Are the readings from real patients or hardware? | **No.** They come from the software simulator |
| Is the model validated for medical use? | **No** |
| Ready to build on? | Yes, for development |

Rough estimate of completeness (judgement, not a measurement): core demo about **90%**, full planned scope about **75%**.

---

## 2. How the system works

```text
Simulator worker (:8095)
   |  POST /api/v1/ingestion/readings   (X-Ingestion-Key)
   v
Spring Boot backend (:8080) <----> PostgreSQL
   |  every 2 s: finds complete 60 s windows (one every 10 s)
   |  calls the AI service (X-Internal-AI-Key) and stores the result
   v
AI service (:8090), frozen Model C

React frontend (:5173)  --- asks the backend every 2 s (polling) --->  :8080
```

- There is **no WebSocket and no Server-Sent Events**. The patient screen polls.
- Polling pauses when the browser tab is hidden and stops when the session ends.
- The frontend never talks to PostgreSQL or to the Python services directly.

---

## 3. What is done

| Part | Technology | What works |
| --- | --- | --- |
| Backend | Java 21, Spring Boot 4.2, PostgreSQL, Flyway | Sign-in, roles (Admin, Operator), staff, patients, devices, assignments, sessions, ingestion, reading history, predictions, simulator control, dashboard summary, prediction review, session reports |
| AI service | Python, FastAPI | Runs Model C (`phase7_model_c:1.0.0`); classes `NORMAL` and `APNEA_EVENT`; rejects poor-quality windows |
| Simulator | Python, FastAPI | Four scenarios, signal-quality presets, start, pause, resume, stop |
| Frontend | React 19, Vite 8 | Sign-in, account and password change, dashboard, patients (list, registration, profile), devices (inventory, registration, details, assignment), monitoring sessions (history, details, report), Event Review, Manage Staff (Admin), live patient monitoring |

### The patient monitoring screen

- Latest SpO₂ and heart rate, freshness and device connectivity
- Synchronised charts with 15 min, 30 min, 1 h, 3 h, full-session and custom ranges; gaps stay visible
- Data availability timeline
- Model window timeline, distribution, window details and history
- Patient, medical, device and session side panels
- Start, end and cancel session; simulator controls
- Light and dark theme

It loads about the last 6 hours of a session.

### Database tables (12)

`users`, `patients`, `patient_contacts`, `patient_medical_details`, `devices`, `device_assignments`, `monitoring_sessions`, `sensor_readings`, `predictions`, `audit_logs`, `simulation_runs`, `inference_window_jobs`

The last two are created by migrations `V5` and `V6`. Migration `V7` adds the review columns `reviewed_by`, `reviewed_at` and `review_note` to `predictions`.

---

## 4. What is not done

| Feature | Backend | Frontend |
| --- | --- | --- |
| Standalone Simulator page | n/a | Not built: the simulator controls live in each patient's monitoring workspace |
| Event "alerts" with thresholds | Not built (no alert table or threshold settings) | Not built; model flags are shown as "Needs review" and reviewed in Event Review |
| Reports as a server-made PDF file | Not built (the report is JSON) | Report page with JSON download and the browser's Print / Save as PDF |
| Live push updates | Not built | The screens poll every 2 to 10 seconds |

Other known limits:

- There is no single script that starts all services without Docker.
- `backend/README.md` is out of date in places (it says the AI and simulator are not built, lists migrations up to `V4` and 165 tests). Follow this document where they differ.
- A fresh `docker compose build --no-cache` has not been verified.

---

## 5. Run it on your computer (Windows, PowerShell)

### 5.1 Install these

| Tool | Version | Tested with |
| --- | --- | --- |
| JDK | 21 | 21.0.12 |
| PostgreSQL | 18 recommended | 18 |
| Python | 3.12 or newer | 3.12.6 |
| Node.js | 20.19+ or 22.12+ | 24.18.0 |
| Git | any recent | |

### 5.2 Get the code

```powershell
git clone https://github.com/AritraDas2003/SomniSense.git
cd SomniSense
git switch feature/live-monitoring-ui
```

All paths below start from this `SomniSense` folder.

### 5.3 Create the databases

Run in `psql` or pgAdmin:

```sql
CREATE DATABASE somnisense_db;
CREATE DATABASE somnisense_test_db;
```

Flyway creates the tables when the backend starts. Do not create them by hand.

> **Already have `somnisense_db` from an earlier version?** Back it up first. Starting this backend applies `V5` and `V6`, and older code may not work with the upgraded database.

### 5.4 Backend settings

```powershell
Copy-Item backend\.env.example backend\.env
```

Generate three different keys (run three times):

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

Fill in `backend\.env`:

| Variable | Value | Must match in |
| --- | --- | --- |
| `DB_PASSWORD` | your PostgreSQL password | |
| `SOMNISENSE_ADMIN_USERNAME` | first admin's username | |
| `SOMNISENSE_ADMIN_EMAIL` | first admin's email | |
| `SOMNISENSE_ADMIN_PASSWORD` | 12 to 72 characters | |
| `INGESTION_API_KEY` | key 1 | simulator |
| `AI_SERVICE_API_KEY` | key 2 | AI service |
| `SIM_WORKER_INTERNAL_KEY` | key 3 | simulator |

- The admin account is created **only while the users table is empty**.
- Keys need at least 32 characters.
- Never commit `.env`.

### 5.5 Install the Python and frontend packages (once)

```powershell
python -m venv ai-service\.venv
ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
python -m venv simulator-worker\.venv
simulator-worker\.venv\Scripts\python.exe -m pip install -r simulator-worker\requirements.txt
cd frontend
npm ci
cd ..
```

### 5.6 Start the four services

Open four PowerShell terminals in the `SomniSense` folder. Start them in this order and leave them running.

The two Python services **do not read `.env` files**. The commands below copy the keys from `backend\.env` into each terminal.

**Terminal 1: AI service**

```powershell
Get-Content backend\.env | Where-Object { $_ -match '^AI_SERVICE_API_KEY=' } | ForEach-Object { $n, $v = $_ -split '=', 2; Set-Item "env:$n" $v.Trim() }
ai-service\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir ai-service --host 127.0.0.1 --port 8090
```

**Terminal 2: simulator**

```powershell
Get-Content backend\.env | Where-Object { $_ -match '^(INGESTION_API_KEY|SIM_WORKER_INTERNAL_KEY)=' } | ForEach-Object { $n, $v = $_ -split '=', 2; Set-Item "env:$n" $v.Trim() }
$env:BACKEND_BASE_URL = 'http://127.0.0.1:8080'
cd simulator-worker
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8095
```

**Terminal 3: backend** (must run from `backend` so that `.env` is found)

```powershell
cd backend
.\mvnw.cmd spring-boot:run
```

**Terminal 4: frontend** (the frontend defaults to port 8081, the Docker address, so point it at the native backend)

```powershell
cd frontend
$env:VITE_API_BASE_URL = 'http://localhost:8080/api/v1'
npm run dev
```

### 5.7 Check that everything is up

| Service | Address |
| --- | --- |
| Backend | `http://localhost:8080/api/v1/health` |
| AI service | `http://127.0.0.1:8090/internal/ai/health` |
| Simulator | `http://127.0.0.1:8095/internal/sim/health` |
| Frontend | `http://localhost:5173` |

Use `localhost` for the frontend, not `127.0.0.1`, or the sign-in cookie will not work. Port 5173 must be free.

### 5.8 See live data

1. Open `http://localhost:5173` and sign in with your admin account.
2. **Add patient**, with source **Simulated**.
3. Open **Devices** and use **Register device** to add a **Simulated** device.
4. On **Devices**, assign the device to the patient.
5. Open the patient, then **Start monitoring session**.
6. Choose a scenario and **Start simulator**.

Readings appear within a few seconds. The first model result takes about a minute. Open **Event Review** to review windows the model flagged, and a session's **Report** for the complete record.

### 5.9 Common problems

| Problem | Likely cause |
| --- | --- |
| Top bar shows **MOCK DATA** | `frontend\.env.local` (or your terminal) sets `VITE_USE_MOCK_API=true`. Remove it and restart the frontend |
| Invalid username or password | Wrong values, or users already existed so the admin in `.env` was not created |
| Simulator will not start | Simulator not running, or `SIM_WORKER_INTERNAL_KEY` differs |
| Readings stay empty | `INGESTION_API_KEY` differs between backend and simulator |
| No model results after 2 minutes | AI service not running, or `AI_SERVICE_API_KEY` differs |
| Backend fails at startup on the database | Wrong password, or tables were created outside Flyway |

---

## 6. How we know the data is not mocked

### What "real" means here

| Layer | Real or simulated |
| --- | --- |
| Sensor readings | **Simulated** by the simulator worker (synthetic signals) |
| Network requests, ingestion, database rows | Real |
| Model calculation | Real model run on the stored simulated readings |
| Sign-in and permissions | Real |
| Patients and hardware | None. Test records only |

The frontend generates no readings or predictions in live mode. It only calculates age and elapsed time, averages long chart ranges, marks gaps, and builds the event list from stored times. The scenario list, time ranges and "60 s window, 10 s stride" label are fixed in code.

Mock code still exists in `frontend/src/services/mocks/` for screen-only work. It runs only when `VITE_USE_MOCK_API=true`.

### Check it yourself

1. The top bar shows **no** "MOCK DATA" label.
2. In the browser's Network tab, requests go to `localhost:8080` about every 2 seconds during a session.
3. Pause the simulator: new readings stop. Resume: they continue.
4. The database fills while the simulator runs:

   ```sql
   SELECT count(*), max(measured_at), max(received_at) FROM sensor_readings;

   SELECT window_end, prediction_status, predicted_class, input_quality_status, confidence_score
   FROM predictions ORDER BY window_end DESC LIMIT 10;
   ```

---

## 7. Test evidence

The tables below are the first test round (29 November 2026). The latest results are in [docs/integration/runtime-validation-report.md](integration/runtime-validation-report.md).

### Automated tests

| Suite | Result |
| --- | --- |
| Backend (`.\mvnw.cmd test`) | 201 of 201 passed |
| AI service (`pytest`) | 7 of 7 passed |
| Simulator (`pytest`) | 10 of 10 passed |
| Frontend (`npm test`) | 12 of 12 passed |
| Frontend build | Succeeded |
| Frontend lint | Clean |

Automated tests use test data, and some replace other parts with stand-ins (the frontend tests replace the backend calls and charts). They are **not** the proof of live data. The live check below is.

### Live system check: 66 of 66 passed

All four services running, real sign-in, seven simulated patients streaming for 200 seconds. Each stored 202 readings and 14 model windows.

| Scenario and preset | Model results (14 windows) | Score range |
| --- | --- | --- |
| `normal_sleep` | 14 Normal | 0.16 to 0.18 |
| `severe_osa` | 14 Apnea event | 0.63 to 0.99 |
| `cheyne_stokes_csa` | 14 Apnea event | 0.73 to 0.86 |
| `moderate_hypopnea` | 10 Apnea event, 4 Normal | 0.12 to 0.76 |
| `normal_sleep` + `DEGRADED` | 14 rejected | none |
| `normal_sleep` + `PROLONGED_DISCONNECT` | 10 Normal, 4 rejected | 0.16 to 0.18 |
| `severe_osa` + `TRANSIENT_DROPOUT` | 6 Apnea event, 8 rejected | 0.97 to 0.99 |

The first result arrived after about 65 seconds.

Also checked: requests without sign-in refused, wrong password refused, writes without a CSRF token refused, operators blocked from staff management, ingestion refused without its key, pause and resume, stop, end, cancel, dashboard summary, and that ending a session stops its simulator.

### Checked in the browser

Sign-in, dashboard, add patient, device assignment, live charts and model results (severe OSA), AI analysis tab, session and device tab, side panels, pause, resume, time-range buttons, end and cancel session, light and dark theme, sign-out.

### Limits of this testing

- A temporary database and temporary keys were used. Backend, AI service and simulator ran from a copy of commit `63c0b30`; the frontend ran from the project folder.
- Setup from a fresh clone on a second computer has **not** been tried.
- Not tested: restarting or losing a service during a session, long sessions, many users, typed custom date ranges, mobile screen sizes, and how the Trends graphs look.
- The model score is **not** a calibrated probability.
- Results on simulated signals **do not** show that the model is accurate for real patients.
