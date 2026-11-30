# SOMNISENSE — Live Academic & Technical Demonstration Runbook

**Target Stack:** Containerised SOMNISENSE (`http://127.0.0.1:8088` — recommended over `localhost` on Windows to avoid IPv6 fallback latency)  
**Estimated Duration:** 15–20 minutes (live UI walkthrough + technical viva defense)  
**Data Disclaimer:** Synthetic simulation data only; not a diagnostic or clinically cleared device.

---

## 1. Pre-Demo Verification Checklist (15 Minutes Before Demo)

Run all checks from `SomniSense_Team` using PowerShell (Windows) or Bash (Linux/macOS):

1. **Ensure Docker Desktop / Engine is running:**
   ```powershell
   docker info --format "{{.ServerVersion}} {{.OSType}}/{{.Architecture}}"
   ```
2. **Start stack (reuse verified built images if already built):**
   ```powershell
   .\scripts\docker\start.ps1 -NoBuild
   ```
3. **Verify all 5 services are `running` and `healthy`:**
   ```powershell
   .\scripts\docker\status.ps1
   .\scripts\docker\health-check.ps1
   ```
4. **Run read-only operational diagnostics (confirm zero secrets leak):**
   ```powershell
   .\scripts\docker\doctor.ps1
   ```
5. **Take a clean pre-demo safety backup (optional but recommended):**
   ```powershell
   .\scripts\docker\backup.ps1
   ```
6. **Pre-flight browser hygiene:**
   - Open an Incognito/Private browser window (or clear cookies/site data for `localhost:8088`) so authentication and CSRF state start cleanly.
   - Read your admin credentials locally from `.env.docker` on your machine — **never** keep `.env.docker` open on a shared projector screen.

---

## 2. Step-by-Step Live Demonstration Walkthrough (17 Steps)

1. **Open Login Page (`/login`):** Navigate to `http://localhost:8088`. Confirm the browser lands on the SomniSense login screen with clean light/dark contrast and no console/network errors.
2. **Verify Protected Route Guard (Quick Check):** Manually attempt to visit `http://localhost:8088/patients` before signing in; show automatic redirect back to `/login`.
3. **Sign In as Staff User:** Enter your configured username and password, then submit. Show redirect to `/dashboard` (`Overview`).
4. **Overview Dashboard (`/dashboard`):** Highlight the KPI summary cards (monitored patients, active sessions, flagged/high-risk summaries, device status) populated directly from Spring Boot + PostgreSQL.
5. **Patients Directory (`/patients`):** Click **Patients** in the left workspace navigation. Review search/filter controls and any persisted synthetic patients (e.g., `PT-UBAPY9YJ` if already seeded).
6. **Device Inventory (`/devices`):** Click **Devices** in the sidebar to inspect registered monitoring device units, battery/signal readiness, and assignment availability.
7. **Create a New Synthetic Patient (`/patients/new`):** Click **Add patient**, fill in synthetic patient demographics and medical notes, and assign an available device (`DEV-...`). Submit and show persistence in PostgreSQL.
8. **Open Patient Monitoring Workspace (`/patients/:patientId`):** Select the patient to enter the 4-tab monitoring cockpit (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`).
9. **Inspect Information Sheets:** Briefly open **Patient info**, **Medical**, **Device**, or **Session** header drawers/sheets to show clinical context accessibility without leaving the live monitor.
10. **Start Monitoring Session:** In the session header bar, start a monitoring session (`ACTIVE`). Note the session timer, `MONITORING` badge, and live polling interval (`2 s`).
11. **Start Simulator (`Normal Sleep`):** In the **Simulator controls** panel, choose scenario `Normal Sleep` (`normal_sleep`) and click **Start simulator**. Wait ~10–20 seconds while real simulated vitals (`SpO2`, heart rate, respiration/airflow, thoracic/abdominal effort) arrive in charts.
12. **Switch Scenario to `Severe OSA` (`severe_osa`):** Stop or restart simulation under `Severe OSA` (`severe_osa`) — or demonstrate `Cheyne-Stokes CSA` / `Moderate Hypopnea` — so observers see oxygen desaturation dips and respiratory amplitude drops reflected across synced Recharts waveforms.
13. **Inspect Synchronised `Trends & Signals` Tab:** Click **Trends & Signals**. Scrub/click across timestamps to show multi-channel temporal alignment and the 60-second highlighted prediction window.
14. **Inspect `AI Analysis` & Sensor Quality Engine (`v1.0.1`) Tab:** Click **AI Analysis** once a 60-second window prediction completes (automatically triggered by the backend scheduler/backfill or manual prediction control). Explain:
    - Predicted sleep-disordered breathing class, probability/confidence, and risk summary.
    - **SQE (`phase3b_sqe:1.0.1`)** overall status (`TRUSTWORTHY` / `DEGRADED_UNCERTAIN` / `SENSOR_INTEGRITY_FAILURE` / `INSUFFICIENT_EVIDENCE`), `modelGateStatus` (`VALID` / `DEGRADED` / `REJECTED`), completeness %, and automatic clinical-review escalation when signal quality degrades.
15. **Toggle Light / Dark Theme:** Click the theme toggle in the top bar/header to demonstrate full light and dark theme responsiveness without losing session state or chart readability.
16. **Inspect `Session & Device` & Sign Out:** Click **Session & Device** to verify simulator/device metadata, then end/pause monitoring cleanly and use **Sign out** from the user menu. Confirm protected URLs immediately redirect to `/login`.
17. **Demonstrate Database Persistence Across Container Restarts (Technical Proof):**
    ```powershell
    .\scripts\docker\stop.ps1
    .\scripts\docker\start.ps1 -NoBuild
    .\scripts\docker\status.ps1
    ```
    Refresh `http://localhost:8088`, sign back in, and show that the newly created synthetic patient, session history, sensor readings, and AI predictions survived full container teardown/recreation.

---

## 3. Technical Talking Points for Viva / Academic Review

- **Security Architecture:** HttpOnly session cookie + `X-XSRF-TOKEN` (`SameSite=Lax`), Spring Security RBAC (`ADMIN`, `OPERATOR`), and non-exposed internal PostgreSQL/AI/Simulator ports (`5432`, `8090`, `8095` unreachable from host).
- **Schema Integrity:** Flyway `V1`–`V8` migrations with Hibernate `ddl-auto=validate` and `spring.flyway.clean-disabled=true` inside PostgreSQL `19.0`.
- **Frozen Model Governance:** Model C `phase7_model_c:1.0.0` (frozen during Phase 7) verifies artifact SHA-256 and feature-schema SHA-256 at `/internal/ai/ready` startup before the backend is permitted to mark `UP`.
- **Sensor Quality Safeguards:** Phase 3B/4.1 Sensor Quality Engine (`v1.0.1`) audits 60-second windows for missingness, physiological range plausibility, and rolling baseline drift so degraded signals trigger clinical review instead of blind confidence.

---

## 4. Safe Failure Recovery During Live Demo

> [!CAUTION]
> **NEVER run `docker compose down -v`, `docker volume prune`, or delete `somnisense_postgres_data` during a demo.** That permanently destroys live session data.

| Symptom | Safe Recovery Command |
|---|---|
| Container exited or `unhealthy` | `.\scripts\docker\status.ps1` then `.\scripts\docker\logs.ps1 -Service <name> -Tail 100` |
| Backend waiting on AI or Postgres | Run `.\scripts\docker\doctor.ps1` and check `/internal/ai/ready` & `pg_isready` status |
| UI shows stale session or 401/403 after restart | Clear browser cookies for `localhost:8088` and log in cleanly via `/login` |
| Need clean service restart **preserving data** | `.\scripts\docker\stop.ps1` followed by `.\scripts\docker\start.ps1 -NoBuild` |
| Local DB state corrupted during practice | Follow isolated restore workflow in [`docs/deployment/DATABASE_BACKUP_AND_RESTORE.md`](../deployment/DATABASE_BACKUP_AND_RESTORE.md) |

---

## 5. Proposed Five-Member Presentation Structure (Workstream F1)

*(These speaking allocations are proposed presentation responsibilities for the academic demonstration, not proof of completed individual implementation. Every presenter should rehearse operating the full system end-to-end.)*

| Presenter & Confirmed Role | Proposed Speaking Segment | Key Screens / Commands | Handover Cue |
|---|---|---|---|
| **Debjit Ghosh** *(Project Lead, ML, AI & API Integration)* | Project introduction, problem statement, AI/ML methodology, model and API integration, results and limitations | Title visual, 5-service boundary, `AI Analysis` tab, Model C `v1.0.0` (`16` predictors), SQE `v1.0.1`, uncalibrated score & external validation disclosures | *"Let's walk through the backend architecture, security, and APIs."* |
| **Aritra Das** *(Backend Developer)* | Backend architecture, Spring Boot services, authentication and APIs | `/login`, unauth redirect, CSRF (`X-XSRF-TOKEN`), RBAC (`ADMIN`/`OPERATOR`), ingestion/scheduler REST APIs | *"With data secured and routed, let's review PostgreSQL persistence and schema design."* |
| **Anurag Roy** *(Database Developer)* | Database design, PostgreSQL, persistence and schema | Flyway `V1`–`V8`, PG 19 persistence across `stop.ps1` -> `start.ps1 -NoBuild`, backup/restore overview | *"Next, let's examine the frontend application architecture and patient workflows."* |
| **Diya Laha** *(Frontend Developer)* | Frontend architecture, user interface and patient-facing workflows | `/dashboard`, `/patients`, `/patients/new`, `/devices`, protected routing and patient onboarding flow | *"Now let's inspect the live monitoring interface, visualisations, and UI integration."* |
| **Koninika Biswas** *(Frontend Developer)* | Frontend components, monitoring interface, visualisation and UI integration | `Overview`, `Trends & Signals`, `Simulator` card (`normal_sleep`, `severe_osa`), Recharts waveforms, SQE badges & theme toggle | *"Thank you — we are ready for panel questions."* |

---

## 6. Timed 15–20 Minute Rehearsal Flow (Workstream F2)

1. **00:00–02:00 — Introduction & Architecture:** Frame overnight apnea screening gap, non-diagnostic research aim, and 5-container Docker Compose boundary (`Nginx/React` -> `Spring Boot` -> `PG19`, `AI`, `Simulator`).
2. **02:00–05:00 — Auth, Security & Data Model:** Show `/login` protected redirect (`401`/`403` CSRF protection, `ADMIN`/`OPERATOR`), mention Flyway `V1`–`V8` (`clean-disabled=true`).
3. **05:00–08:30 — Patient, Device & Session Lifecycle:** Walkthrough `/dashboard` KPIs, create synthetic patient `/patients/new`, assign `DEV-...` on `/devices`, open `/patients/:id`, show info drawers, click **Start monitoring session**.
4. **08:30–12:00 — Live Simulator & Waveforms:** Start `normal_sleep` then `severe_osa`, explain `1 Hz` ingestion with `X-API-Key` and fencing (`workerGeneration`), inspect synchronised Recharts waveforms & gap preservation.
5. **12:00–15:30 — AI Analysis & SQE (`v1.0.1`):** Open `AI Analysis` tab after `60s` window completes; highlight `phase7_model_c:1.0.0`, uncalibrated score warning, `TRUSTWORTHY` / `DEGRADED_UNCERTAIN` / `SENSOR_INTEGRITY_FAILURE` / `INSUFFICIENT_EVIDENCE` safeguards.
6. **15:30–18:00 — Operations, Limitations & Wrap-up:** Toggle dark theme, click **End monitoring** -> `ENDED`, optionally show `status.ps1` / `stop.ps1` -> `start.ps1 -NoBuild`, state SHHS/synthetic/MESA limitations honestly.

---

## 7. Mock Viva Question & Answer Bank — All 15 Topics (Workstream F3)

1. **Sleep Apnea Fundamentals:** *What physiological signals does SOMNISENSE inspect?* Continuous `1 Hz` arterial oxygen saturation (`SpO2 %`) and heart rate (`bpm`) capturing periodic apneic desaturation dips and post-apnea arousal tachycardia surges.
2. **ML Methodology:** *Why causal windows instead of random train/test shuffles?* Random window splitting leaks neighboring overlapping windows from the same patient across train and test sets (`10s` stride over `60s` windows); SOMNISENSE uses patient-clustered evaluation (`Gate 5`) and strictly causal `[t-360s, t)` availability (`t_avail = w_end`).
3. **Dataset & Preprocessing:** *Where did training data come from and how are gaps handled?* Curated SHHS (`v0.21.0`, `N = 96,659` windows across `50` patients, `51.09%` positive). Readings align onto a `1 Hz` deterministic causal grid; missing samples stay `NaN` rather than zero-filled across multi-second gaps.
4. **Feature Extraction:** *What are the 16 Model C features?* Eight SpO2 predictors (`spo2_mean`, `spo2_min`, `spo2_max`, `spo2_std`, `spo2_rolling_baseline`, `spo2_max_desaturation_depth`, `spo2_time_below_90`, `spo2_time_below_95`) and eight HR predictors (`hr_mean`, `hr_min`, `hr_max`, `hr_std`, `hr_range`, `hr_slope`, `hr_sampled_rmssd`, `hr_mean_absolute_diff`), computed using a `300s` rolling baseline buffer (`360s` total context).
5. **Logistic Regression:** *Why a frozen L2 Logistic Regression pipeline (`C=1.0`, `lbfgs`)?* High clinical interpretability, deterministic millisecond inference (`<20 ms` full `360s` window), median imputation + standard scaling captured transparently inside `model_metadata.json`, and zero runtime drift (`model_c_pipeline.joblib` SHA-256 verified at boot).
6. **Model Evaluation:** *What are internal metrics vs calibration?* Patient-clustered 5-fold CV achieved pooled AUROC `0.8500` (`95% CI: 0.8032–0.8859`) and AUPRC `0.8176` (`0.7337–0.8846`); however, probability calibration is **not established** (`ECE = 8.03%`, slope `0.8594`), so scores at threshold `0.50` are uncalibrated model scores, never diagnostic probabilities.
7. **Sensor Quality Engine (SQE):** *How does SQE `v1.0.1` prevent garbage-in, garbage-out predictions?* It inspects channel completeness, gap length (`>15s`), out-of-model ranges (`SpO2 < 50%` or `HR < 30` / `> 220`), high-frequency noise, drift/jumps, and extended joint freezes (`v1.0.1` adds `>=180s` joint freeze rules while keeping `v1.0.0` test parity), gating invalid/corrupted windows to `REJECTED` or `DEGRADED_UNCERTAIN` (`NEEDS_REVIEW`).
8. **Spring Boot & REST APIs:** *How does Spring Boot orchestrate ingestion and inference safely?* All DB writes go solely through Spring Boot (`/api/v1/*`); `SlidingWindowScheduler` + `InferenceJobService` claim idempotent windows with retries and persist immutable `Prediction` rows + V8 quality fields; stale simulator workers are rejected (`409`) via `workerGeneration` fencing.
9. **React Architecture:** *Why keep REST polling (`2s`) over WebSockets?* `useLiveMonitoring.js` polls incrementally with a `180s` backfill overlap window only while the session is `ACTIVE` and browser tab is visible, handles reconnects/session expiry uniformly over HTTP cookies/CSRF, and stops immediately when the session ends.
10. **PostgreSQL & Flyway:** *How is schema integrity enforced?* Flyway executes `V1`–`V8` deterministically, `spring.flyway.clean-disabled=true` blocks accidental wipes, Hibernate `ddl-auto=validate` checks Java entities against tables at boot, and `somnisense_postgres_data` mounts cleanly to PG 19's `/var/lib/postgresql` (`PGDATA=/var/lib/postgresql/19/docker`).
11. **Docker Architecture:** *Why are only port `8088` open?* Defense-in-depth: Nginx exposes only `127.0.0.1:8088->8080`, blocks `/internal/` with `404`, and proxies `/api/` to Spring Boot inside private `somnisense-net`. `postgres` (`5432`), `ai-service` (`8090`), and `simulator-worker` (`8095`) stay unpublished and non-root (`cap_drop: ALL`).
12. **Auth & Security:** *How are browser sessions and service calls protected?* Browser routes use `HttpOnly` `JSESSIONID` + `SameSite=Lax` + double-submit `X-XSRF-TOKEN` (`CookieCsrfTokenRepository`), `ActiveUserCheckFilter` immediately revokes deactivated users (`401`), and service calls use three distinct 256-bit internal API keys (`INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`).
13. **Testing:** *What verified our integration?* Re-executed in Phase 4.5 (`SOMNISENSE-MCA-RC1`): Backend `222/222` (isolated PG19), AI `22/22`, Simulator `10/10`, Phase 3D `10/10`, Phase 3E `3/3`, Frontend `15/15` + `0` lint errors, Chromium E2E across `1440×900`, `820×1180`, `390×844`, and a `10`-minute (`609.84s`) Docker stability run (`0` restarts, `0` 5xx errors).
14. **Scientific Limitations:** *Can this diagnose patients today?* No. Model C was trained/evaluated on curated SHHS cohort windows, UCDDB showed cohort-shift sensitivity, MESA Sleep confirmatory evaluation awaits data approval, SQE rules are heuristic (not clinically cleared), and live signals come from mathematical simulation rather than medical hardware.
15. **Future Development:** *What comes after Phase 4.6/4.7?* Execute MESA external validation once approved, add calibration assessment, build staff admin UI & in-app password change dialog, integrate authenticated wearable hardware telemetry, and configure external TLS/secret management before any remote pilot.
