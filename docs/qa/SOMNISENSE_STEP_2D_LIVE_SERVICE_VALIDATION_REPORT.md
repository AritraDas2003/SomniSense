# SOMNISENSE Complete System Validation Campaign — Step 2D: Live Service Health and Connectivity

- **Campaign Step:** Step 2D (Live Service Startup, Health/Readiness, Auth/CSRF, CORS, Internal Auth & Connectivity Paths)
- **Execution Date:** 2026-11-27
- **Repository:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`
- **Branch:** `stage4/continuous-monitoring-simulator`
- **Baseline Commit (`HEAD`):** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Verdict:** **STEP 2D PASS WITH WARNINGS**

> **Verdict Rationale:** All `5` stack components (isolated PostgreSQL 19.0, `ai-service`, `simulator-worker`, Spring Boot backend on port `8081`, and Vite LIVE frontend on port `5173`) started cleanly, bound exclusively to `127.0.0.1`, passed **26/26** distinct live HTTP health, readiness, authentication/session/CSRF, CORS, and internal service authentication probes (`exit 0`), and tore down cleanly with zero impact on `PEMHTTPD-x64` (`8080`) or host `postgresql-x64-19` (`Stopped`). The **WITH WARNINGS** qualifier reflects non-blocking runtime/environment advisories observed (Flyway PostgreSQL 19.0 advisory warning, Maven optional metadata HTTP `401` notices, port `8080` occupied by host `PEMHTTPD-x64` requiring backend port `8081`, a non-impacting `psql` inspection column typo `users.active` vs `users.is_active` after `user_count=1` was verified, and a hardcoded `total=21` print label in `step2d_http_probes.log` despite all `26` `[PASS]` probe lines executing cleanly). Full end-to-end simulation streaming, 60s Model C evaluation, and Chromium Playwright browser workflows remain **NOT VERIFIED** in Step 2D and are deferred to **Step 2E**.

---

## 1. Pre-Execution Baseline & Port Allocation

| Component | Configured Endpoint | Pre-Run State | Notes |
|---|---|---|---|
| Isolated PostgreSQL 19.0 | `127.0.0.1:53385` (`somnisense_step2d_db`) | Dynamically allocated free port | Host `postgresql-x64-19` (`5432`) remained `Stopped` |
| Python AI Service (`ai-service`) | `http://127.0.0.1:8090` | Free (`0` listeners) | External `.venv\Scripts\python.exe` (`Python 3.14.10`) |
| Python Simulator Worker (`simulator-worker`) | `http://127.0.0.1:8095` | Free (`0` listeners) | `BACKEND_BASE_URL=http://127.0.0.1:8081` |
| Spring Boot Backend (`backend`) | `http://127.0.0.1:8081` | Free (`0` listeners) | Host `PEMHTTPD-x64` (`PID 7124`) on `8080` left untouched |
| React/Vite Frontend (`frontend`, LIVE mode) | `http://127.0.0.1:5173` | Free (`0` listeners) | `VITE_USE_MOCK_API=false`, `VITE_API_BASE_URL=http://127.0.0.1:8081/api/v1` |

---

## 2. Live Process Startup & Recorded Process IDs

All services bound exclusively to loopback (`127.0.0.1`) and were tracked from startup through teardown:

| Service | Wrapper / Parent PID | Listening Socket PID | Bind Address & Port | Startup / Readiness Evidence | Status |
|---|---:|---:|---|---|---|
| Temporary PostgreSQL 19.0 | `30592` (`postgres.exe`) | `30592` | `127.0.0.1:53385` | `initdb` (`scram-sha-256`, `--no-locale`), `CREATE DATABASE somnisense_step2d_db` | **PASS** |
| Python `ai-service` | `15348` | `14588` | `127.0.0.1:8090` | `Loaded frozen Model C (phase7_model_c:1.0.0) sha256=faef00b0...` | **PASS** |
| Python `simulator-worker` | `11736` | `31556` | `127.0.0.1:8095` | `Initialized simulator-worker instance=sim-worker-e23c1fd3 (zero DB drivers)` | **PASS** |
| Spring Boot Backend | `28980` (`cmd.exe`) | `29516` (`java.exe`) | `127.0.0.1:8081` | `Started BackendApplication in 7.07 seconds` | **PASS** |
| React / Vite Dev Server | `6140` (`cmd.exe`) | `30864` (`node.exe`) | `127.0.0.1:5173` | `VITE v8.3.8 ready in 1222 ms` | **PASS** |

---

## 3. Live HTTP Health & Readiness Verification (7/7 PASS)

| Probe Target | Method & URL | Expected | Observed Response | Status |
|---|---|---|---|---|
| AI Service Health | `GET http://127.0.0.1:8090/internal/ai/health` | `200 UP` | `200`, `{"status": "UP", "service": "somnisense-ai"}` | **PASS** |
| AI Service Readiness | `GET http://127.0.0.1:8090/internal/ai/ready` | `200 READY` + Model C SHA-256 | `200`, `modelVersion=phase7_model_c:1.0.0`, `modelSha256=faef00b0...`, `schemaSha256=c4d1b2e2...`, `authConfigured=True` | **PASS** |
| Simulator Health | `GET http://127.0.0.1:8095/internal/sim/health` | `200 UP`, no DB | `200`, `status=UP`, `workerInstanceId=sim-worker-e23c1fd3`, `activeRuns=0`, `databaseAccess=False` | **PASS** |
| Simulator Readiness | `GET http://127.0.0.1:8095/internal/sim/ready` | `200 READY`, no DB | `200`, `status=READY`, `databaseAccess=False` | **PASS** |
| Backend Public Health | `GET http://127.0.0.1:8081/api/v1/health` | `200 UP` | `200`, `{"message":"Backend is running successfully","status":"UP","application":"SomniSense Backend"}` | **PASS** |
| Backend Actuator Health | `GET http://127.0.0.1:8081/actuator/health` | `200 UP` | `200`, `{"groups":["liveness","readiness"],"status":"UP"}` | **PASS** |
| Frontend Vite Dev Root | `GET http://127.0.0.1:5173/` | `200` HTML shell | `200`, HTML document (`639` chars, `id="root"` present) | **PASS** |

---

## 4. Authentication, Session Cookies & CSRF Verification (10/10 PASS)

Verified against live Spring Boot (`127.0.0.1:8081`) with `AdminBootstrap` creating ephemeral user `step2d_admin` (`ADMIN`):

| Check | Request | Observed HTTP & Cookie/Payload Result | Status |
|---|---|---|---|
| Unauthenticated `/auth/me` | `GET /api/v1/auth/me` (no cookie) | `401 Unauthorized` | **PASS** |
| Unauthenticated `/dashboard/summary` | `GET /api/v1/dashboard/summary` (no cookie) | `401 Unauthorized` | **PASS** |
| CSRF Bootstrap | `GET /api/v1/auth/csrf` | `200 OK`, issued `XSRF-TOKEN` cookie | **PASS** |
| Login without CSRF Header | `POST /api/v1/auth/login` (no `X-XSRF-TOKEN`) | `403 Forbidden`, `code=CSRF_TOKEN_INVALID` | **PASS** |
| Login with CSRF Header | `POST /api/v1/auth/login` (with `X-XSRF-TOKEN`) | `200 OK`, issued `JSESSIONID`, `username=step2d_admin`, `role=ADMIN` | **PASS** |
| Authenticated Identity | `GET /api/v1/auth/me` (with session cookie) | `200 OK`, `user=step2d_admin` | **PASS** |
| Authenticated Dashboard Summary | `GET /api/v1/dashboard/summary` (with session cookie) | `200 OK`, `modelVersion=phase7_model_c:1.0.0`, `patientCount=0`, `activeSessions=0`, `activeSessionsTruncated=False` | **PASS** |
| Logout without CSRF Header | `POST /api/v1/auth/logout` (no `X-XSRF-TOKEN`) | `403 Forbidden` | **PASS** |
| Logout with CSRF Header | `POST /api/v1/auth/logout` (with rotated `X-XSRF-TOKEN`) | `204 No Content` | **PASS** |
| Post-logout Session Invalidation | `GET /api/v1/auth/me` (after logout) | `401 Unauthorized` | **PASS** |

---

## 5. CORS & Internal Service Authentication Verification (9/9 PASS)

### 5.1 CORS Preflight (`OPTIONS http://127.0.0.1:8081/api/v1/dashboard/summary`) — `3/3`
| Origin | Expected | Observed Headers & Status | Status |
|---|---|---|---|
| `http://127.0.0.1:5173` | Allowed with credentials | `200`, `Access-Control-Allow-Origin: http://127.0.0.1:5173`, `Access-Control-Allow-Credentials: true` | **PASS** |
| `http://localhost:5173` | Allowed with credentials | `200`, `Access-Control-Allow-Origin: http://localhost:5173`, `Access-Control-Allow-Credentials: true` | **PASS** |
| `http://evil.example` | Rejected | `403`, `Access-Control-Allow-Origin` omitted (`None`) | **PASS** |

### 5.2 Internal Service Key Enforcement — `6/6`
| Service & Endpoint | Header Condition | Observed Status | Status |
|---|---|---|---|
| `POST http://127.0.0.1:8090/internal/ai/evaluate-window` | Missing `X-Internal-AI-Key` | `401 Unauthorized` | **PASS** |
| `POST http://127.0.0.1:8090/internal/ai/evaluate-window` | Wrong `X-Internal-AI-Key` | `401 Unauthorized` | **PASS** |
| `POST http://127.0.0.1:8090/internal/ai/evaluate-window` | Valid `X-Internal-AI-Key`, `{}` payload | `400 Bad Request` (auth passed, schema validation rejected `{}`) | **PASS** |
| `POST http://127.0.0.1:8095/internal/sim/start` | Missing `X-Internal-Sim-Key` | `401 Unauthorized` | **PASS** |
| `POST http://127.0.0.1:8095/internal/sim/start` | Wrong `X-Internal-Sim-Key` | `401 Unauthorized` | **PASS** |
| `POST http://127.0.0.1:8095/internal/sim/start` | Valid `X-Internal-Sim-Key`, `{}` payload | `400 Bad Request` (auth passed, schema validation rejected `{}`) | **PASS** |

---

## 6. Service Connectivity Paths & Database Wiring

Distinguishing verified runtime connectivity from full end-to-end feature execution:

| Connectivity Path | Verification Basis | Result | Scope Boundary |
|---|---|---|---|
| Spring Boot <-> PostgreSQL 19.0 (`127.0.0.1:53385/somnisense_step2d_db`) | Live Flyway migrations `V1`–`V6` (`success=t`), Hibernate `ddl-auto=validate`, `AdminBootstrap` insert (`user_count=1`), `GET /dashboard/summary` & `SlidingWindowScheduler` SQL polling | **PASS (Verified Live)** | — |
| Probe Client -> Frontend (`127.0.0.1:5173`) & Backend (`127.0.0.1:8081`) + CORS | Live Vite serving + CORS preflight approval for `127.0.0.1:5173` / `localhost:5173` | **PASS (Verified Live)** | Full browser SPA interaction deferred to **Step 2E** |
| Spring Boot <-> AI Service (`127.0.0.1:8090`) | Both services live, `AI_SERVICE_BASE_URL` & `AI_SERVICE_API_KEY` wired, Model C loaded & `X-Internal-AI-Key` validated | **PASS (Health/Auth/Wiring)** | End-to-end 60s window inference deferred to **Step 2E** |
| Simulator Worker (`127.0.0.1:8095`) <-> Spring Boot (`127.0.0.1:8081`) | Both services live, `BACKEND_BASE_URL` / `SIM_WORKER_BASE_URL` / `SIM_INGESTION_BASE_URL` & keys wired, `X-Internal-Sim-Key` validated | **PASS (Health/Auth/Wiring)** | Live simulation streaming & ingestion deferred to **Step 2E** |

---

## 7. Warnings & Non-Blocking Observations

1. **Flyway PostgreSQL 19.0 advisory:** `WARN ... Using PostgreSQL 19.0 which is newer than the version Flyway has been verified with. The latest verified version of PostgreSQL is 18.` (`V1`–`V6` applied in `0.079 s`).
2. **Maven optional repository metadata `401` warnings:** Standard `Could not transfer metadata /.meta/prefixes.txt` on external `flyway-community-db-support` and `MavenFeed` endpoints during `mvnw.cmd spring-boot:run`.
3. **Host port `8080` / `5432` layout:** `PEMHTTPD-x64` (`PID 7124` on `8080`) required backend port `8081`, and stopped host `postgresql-x64-19` required an isolated `%TEMP%` PostgreSQL 19 cluster on port `53385`.
4. **Inspection SQL column notice:** In `step2d_db_inspect.log`, after `flyway_schema_history` (`6` rows) and `user_count=1` succeeded, a secondary `psql` inspection clause referenced `users.active` instead of `users.is_active` (ad-hoc probe query typo only; Spring Boot & Hibernate schema validation passed cleanly).
5. **Probe summary string reconciliation:** `step2d_http_probes.log` executed and printed `[PASS]` for `26` distinct HTTP probes (`7` health/readiness + `10` auth/session/CSRF + `3` CORS + `6` internal auth; `26` passed, `0` failed, `0` skipped, `0` overlapping), while its final summary line printed a hardcoded `PROBE_SUMMARY: total=21 failures=0` literal from the runner script.

---

## 8. Cleanup & Post-Execution Integrity Checks

| Check | Observed Result | Status |
|---|---|---|
| Temporary PostgreSQL shutdown (`pg_ctl -m fast stop`) | `pg_ctl_exit=0`, `proc_exited=True` | **PASS** |
| Temporary directory `%TEMP%\somnisense_step2d_*` removed | `CLEANUP_DIR_REMOVED=True` (`0` remaining dirs) | **PASS** |
| Step 2D ports (`53385`, `8090`, `8095`, `8081`, `5173`) freed | `CLEANUP_PORTS_FREE=True` (`0` listeners) | **PASS** |
| Unrelated `PEMHTTPD-x64` (`8080`) untouched | `Running`, `PID 7124` unchanged | **PASS** |
| Host `postgresql-x64-19` (`5432`) untouched | Remains `Stopped` | **PASS** |
| Residual `postgres.exe` / `python.exe` / `node.exe` / app `java.exe` processes | `0` (only VS Code IDE language servers `PID 25904` & `PID 5500`) | **PASS** |
| Git branch & `HEAD` | `stage4/continuous-monitoring-simulator` at `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`, `0` tracked edits | **PASS** |
| Frozen Model C SHA-256 hashes | All `5` digests unchanged | **PASS** |
| Read-only prototype `C:\Users\LORD\Downloads\Minor_Project\SomniSense` | Untouched (`test_simulator_s3.py` mtime `2026-11-24 19:49:26`) | **PASS** |

---

## 9. Final Verdict

**STEP 2D PASS WITH WARNINGS**

All 5 services started cleanly, passed all 26 distinct live HTTP health, readiness, authentication/CSRF, CORS, and internal key probes, and tore down with zero residual processes or host modifications. Ready to proceed to **Step 2E** (full-stack end-to-end simulation, Model C evaluation, and Chromium Playwright UI validation) when authorized.
