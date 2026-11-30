# SOMNISENSE — Hands-On Team System Practical Exercises

Use this 10-exercise lab sequence on your own local workstation so every team member can operate, trace, verify, and troubleshoot the complete five-container stack independently.

> [!NOTE]
> Use dedicated synthetic records named `EX-<YOUR-INITIALS>` during exercises. **Never delete** existing demonstration data or run `docker compose down -v`.

---

## Exercise 1: Docker Deployment & Network Isolation
- **Learning Objective:** Launch all 5 services and understand internal vs published boundaries.
- **Preparation:** Docker Desktop / Engine running; `.env.docker` generated via `.\scripts\docker\setup.ps1` (or `setup.sh`).
- **Steps:**
  1. Run `.\scripts\docker\start.ps1` (or `-NoBuild` if images exist).
  2. Run `.\scripts\docker\status.ps1` and `.\scripts\docker\doctor.ps1`.
  3. Inspect published ports and probe `http://127.0.0.1:8088/healthz` and `http://127.0.0.1:8088/internal/ai/ready`.
- **Expected Observations:** All 5 containers `running` + `healthy` with `0` restarts; `/healthz` returns `200`; `/internal/ai/ready` via host `8088` returns `404` (blocked by Nginx); only `127.0.0.1:8088` appears published.
- **Explanation:** Nginx acts as the single ingress gateway, keeping PostgreSQL (`5432`), Spring Boot (`8080`), AI (`8090`), and Simulator (`8095`) on private `somnisense_somnisense-net`.
- **Completion Criteria:** `doctor.ps1` exits `0` with all 5 containers `healthy`.

## Exercise 2: Authentication, CSRF & RBAC Separation
- **Learning Objective:** Observe session cookies, `X-XSRF-TOKEN` enforcement, and `ADMIN` vs `OPERATOR` permissions.
- **Preparation:** Stack running cleanly; clean/Incognito browser window at `http://127.0.0.1:8088`.
- **Steps:**
  1. Visit `http://127.0.0.1:8088/patients` while signed out.
  2. Run a curl/PowerShell `Invoke-WebRequest` to `http://127.0.0.1:8088/api/v1/patients` without cookies.
  3. Send an unauthenticated `POST` to `/api/v1/sessions` without `X-XSRF-TOKEN`.
  4. Sign in via `/login` using your `ADMIN` credentials from local `.env.docker` (never screenshot `.env.docker`), then sign out cleanly.
- **Expected Observations:** Browser `/patients` redirects to `/login`; raw `GET` returns `401`; CSRF-less `POST` returns `403`; login redirects to `/dashboard`; logout returns to `/login`.
- **Explanation:** Spring Security combines `HttpOnly` `JSESSIONID` cookies with `CookieCsrfTokenRepository` (`X-XSRF-TOKEN`) and `@PreAuthorize` role guards (`ADMIN`, `OPERATOR`).
- **Completion Criteria:** Verified `401`, `403`, authenticated login (`200`), and post-logout redirect.

## Exercise 3: Patient & Device Provisioning
- **Learning Objective:** Create a synthetic `SIMULATED` patient and bind a simulated monitoring device.
- **Preparation:** Logged in as `ADMIN` at `/dashboard`.
- **Steps:**
  1. Navigate to **Patients** -> **Add patient** (`/patients/new`).
  2. Enter `Full name = "Exercise Synthetic Lab"`, `Alias = "EX-LAB-01"`, `Source = SIMULATED`, and click **Create patient**.
  3. Navigate to **Devices** (`/devices`), register or pick an available `SIMULATED` device (`DEV-...`), assign it to `EX-LAB-01`, and open `/patients/<id>`.
- **Expected Observations:** Backend generates patient code `PT-...`; device assignment displays `Assigned` in patient header context bar.
- **Explanation:** Spring Boot enforces source-type matching (`SIMULATED` patient <-> `SIMULATED` device) and unique active device assignments (`V2` constraint).
- **Completion Criteria:** Patient workspace opens showing assigned device code (`DEV-...`).

## Exercise 4: Monitoring Session Lifecycle
- **Learning Objective:** Walk through `NOT MONITORING` -> `ACTIVE` -> `ENDED` (and understand `CANCELLED`).
- **Preparation:** Patient workspace open on `EX-LAB-01` with assigned device.
- **Steps:**
  1. Click **Start monitoring session**. Observe status badges, elapsed timer, and simulator card appearing.
  2. Click **Session** sheet in header to view `SES-...` metadata and start event.
  3. Verify `End monitoring` opens confirmation modal `"End this monitoring session?"` (keep monitoring for Exercise 5).
- **Expected Observations:** Header switches to `ACTIVE`; `V3` enforces at most one `ACTIVE` session per patient/assignment.
- **Explanation:** Session timestamps (`startedAt`, `endedAt`) are server-authoritative in UTC; terminal `ENDED` and `CANCELLED` states cannot transition between each other (`409 Conflict`).
- **Completion Criteria:** `ACTIVE` session running cleanly on `EX-LAB-01`.

## Exercise 5: Simulator Operation (`normal_sleep` & `severe_osa`)
- **Learning Objective:** Generate deterministic physiological telemetry and pause/resume/stop simulator runs cleanly.
- **Preparation:** `ACTIVE` session from Exercise 4.
- **Steps:**
  1. Choose **Normal Sleep (`normal_sleep`)** (`seed=42`) -> click **Start simulator** -> watch readings for 25s.
  2. Click **Pause simulator**, wait 5s, click **Resume simulator**, then **Stop simulator**.
  3. Switch scenario to **Severe OSA (`severe_osa`)** -> click **Start simulator** and run for at least 75s.
- **Expected Observations:** Simulator badge transitions `Streaming` -> `Paused` -> `Streaming` -> `Stopped`, incrementing `step` monotonically with fencing `gen #`.
- **Explanation:** `simulator-worker` (`databaseAccess=false`) generates `1 Hz` physiological samples deterministically and posts batches to Spring Boot `/api/v1/ingestion/readings` using `INGESTION_API_KEY`.
- **Completion Criteria:** Live `SpO2` dips below `90%` and heart-rate surges appear under `severe_osa`.

## Exercise 6: Live Sensor Visualisation & Themes
- **Learning Objective:** Explore synchronised Recharts visualisations, time ranges, gap behavior, and themes.
- **Preparation:** Simulator actively streaming on `EX-LAB-01`.
- **Steps:**
  1. Open **Overview** and **Trends & Signals** tabs.
  2. Switch time ranges (`15 min`, `30 min`, `Custom`) and scrub mouse cursor across synced `SpO2` & `Heart-rate` charts.
  3. Click top-bar **Toggle color theme** (`Sun`/`Moon`) to inspect Light and Dark themes.
- **Expected Observations:** Crosshairs move synchronously across charts; connection pill reads `FRESH` while data arrives and dark theme updates chart/card contrast cleanly.
- **Explanation:** Frontend `useLiveMonitoring.js` polls every `2s` (with `180s` overlap backfill window) only while session is `ACTIVE` and page is visible; `toChartSeries` inserts explicit `null` points across gaps `>5s` so charts never interpolate across disconnects.
- **Completion Criteria:** Both tabs and both themes inspected with zero console errors.

## Exercise 7: Model C AI Inference & 60s Window Inspection
- **Learning Objective:** Understand `60s` sliding windows (`10s` stride), `360s` causal context, and `16` features.
- **Preparation:** `severe_osa` running >= 75s so at least 1 window completes.
- **Steps:**
  1. Click **AI Analysis** tab (`#monitor-tab-ai`).
  2. Click a tile on **AI classification timeline** or an entry in **Prediction history**.
  3. Read highlighted chart interval, `Model version`, uncalibrated score bar, and bottom disclaimer.
- **Expected Observations:** `phase7_model_c:1.0.0` shows window prediction (`Apnea event` or `Normal`), `Needs review` or `Completed` badge, uncalibrated `%` score, and non-diagnostic disclosure.
- **Explanation:** Backend scheduler claims eligible `[windowStart, windowEnd)` `60s` windows along with `[windowEnd-360s, windowEnd)` context readings (`300s` rolling baseline + `60s` window) and invokes `/internal/ai/evaluate-window`.
- **Completion Criteria:** Explained why window score is uncalibrated and why `threshold=0.50` triggers class split cleanly.

## Exercise 8: Sensor Quality Engine (`phase3b_sqe:1.0.1`) Behaviour
- **Learning Objective:** Trace SQE gating outcomes (`VALID` vs `DEGRADED` vs `REJECTED`).
- **Preparation:** AI Analysis tab open on `EX-LAB-01`, plus optional read-only look at AI unit tests.
- **Steps:**
  1. Inspect **Input quality** and **Quality engine** fields on a `severe_osa` window (`TRUSTWORTHY (SpO2: VALID, HR: VALID)`, `phase3b_sqe:1.0.1`).
  2. Inspect [`ai-service/app/sensor_quality.py`](../../ai-service/app/sensor_quality.py) or `workstream_d_scenario_sqe_matrix.json` to trace what happens on: missing SpO2 (`SPO2:REJECT_EMPTY`), `45s` disconnect (`REJECT_GAP_DOMINATED_45S`), joint freeze (`JOINT_EXTENDED_FREEZE`), excessive noise (`EXCESSIVE_SIGNAL_NOISE`), and out-of-model range (`SPO2:OUT_OF_MODEL_RANGE`).
- **Expected Observations:** Clean simulated windows show `TRUSTWORTHY`; corrupted/insufficient windows reject inference (`REJECTED`, no fabricated class/score) or mark `DEGRADED_UNCERTAIN` (`NEEDS_REVIEW`).
- **Explanation:** SQE acts as an engineering safety gate so faulty wearable telemetry cannot masquerade as high-confidence clinical predictions.
- **Completion Criteria:** Correctly distinguish `overallStatus` (`TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`) vs `modelGateStatus` (`VALID`, `DEGRADED`, `REJECTED`).

## Exercise 9: PostgreSQL Persistence Verification
- **Learning Objective:** Query PostgreSQL safely (read-only) to confirm normalized persistence and Flyway history.
- **Preparation:** End the exercise monitoring session cleanly via UI (**End monitoring** -> **End session** -> confirm `ENDED`).
- **Steps:**
  1. Inspect row counts read-only:
     ```powershell
     .\scripts\docker\doctor.ps1
     ```
  2. Inspect Flyway migrations via read-only `psql` query inside container:
     ```powershell
     docker compose -f compose.yaml --env-file .env.docker exec -T postgres psql -U postgres -d somnisense_db -c "SELECT version, description, success FROM flyway_schema_history ORDER BY installed_rank;"
     ```
- **Expected Observations:** All 8 migrations (`1`–`8`) report `success=t`; patient, session, reading, and prediction rows match UI counts.
- **Explanation:** Spring Boot JPA + native ingestion SQL own PostgreSQL `19.0` exclusively; neither Python service connects directly to DB (`databaseAccess=false`).
- **Completion Criteria:** Verified `flyway_ok=8` and `EX-LAB-01` session rows stored cleanly.

## Exercise 10: Diagnostics, Safe Restart & Online Backup Verification
- **Learning Objective:** Practice safe non-destructive diagnostics, container restart persistence, and `pg_dump` backup verification.
- **Preparation:** Session ended cleanly in Exercise 9.
- **Steps:**
  1. Run `.\scripts\docker\backup.ps1` (or `./scripts/docker/backup.sh`). Note generated file size and `pg_restore --list` TOC count.
  2. Run `.\scripts\docker\stop.ps1` (notice zero `-v`!).
  3. Run `.\scripts\docker\start.ps1 -NoBuild` and `.\scripts\docker\doctor.ps1`.
  4. Sign back in at `http://127.0.0.1:8088` and confirm `EX-LAB-01` telemetry survived recreation.
- **Expected Observations:** Backup succeeds without downtime; after `stop` + `start -NoBuild`, every container becomes `healthy` and all data persists intact in `somnisense_postgres_data`.
- **Completion Criteria:** Completed verified online backup + restart persistence check with zero data loss.
