# SOMNISENSE — Antigravity Account Migration Environment Preflight

**Status:** VERIFIED WITH LIMITATIONS  
**Readiness for Phase 3A.2:** READY  
**Mode:** Read-only environment inspection (no packages installed/upgraded, no venvs recreated, no services modified, no Git mutations, no secret values printed).

---

## 1. Summary Verdict

| Check Area | Status | Key Observation |
|---|---|---|
| Workspace & Prototype | `VERIFIED` | Active workspace `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`; read-only prototype `C:\Users\LORD\Downloads\Minor_Project\SomniSense` present and untouched. |
| Git Baseline & Tree | `VERIFIED` | Branch `stage4/continuous-monitoring-simulator` at HEAD `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`; `git diff --check` clean; 28 modified tracked files (`M`) and 16 untracked paths (`??`) preserved. |
| Python Interpreter & Packages | `VERIFIED` | `Python 3.14.10` (`C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe`) with `numpy 2.5.3`, `pandas 3.0.5`, `scipy 1.18.1`, `scikit-learn 1.9.1`, `fastapi 0.163.1`, `pytest 9.1.1`, `playwright 1.65.2`. |
| Java & Maven Wrapper | `VERIFIED` | `openjdk version "21.0.13" 2026-10-20 LTS` (`Temurin-21.0.13+9`) and `Apache Maven 3.10.1` via `backend\mvnw.cmd`. |
| Node.js, npm & Frontend | `VERIFIED` | `Node v26.13.1`, `npm 11.20.0`, `frontend\package.json` present, `frontend\node_modules` present. |
| PostgreSQL 19 & Temp Infra | `VERIFIED` | `psql`, `initdb`, `postgres`, `pg_ctl` all `(PostgreSQL) 19.0`; `%TEMP%` directory present. |
| Protected Host Services & Ports | `VERIFIED` | `PEMHTTPD-x64` is `Running` (untouched); `postgresql-x64-19` is `Stopped` (untouched); ports `8081`, `8090`, `8095`, `5173` are free. |
| Project Configs & Migrations | `VERIFIED WITH LIMITATIONS` | `application.properties`, `application-test.properties`, `backend\.env.example`, `V7__phase3a_late_data_and_backfill.sql`, `V8__phase3c_sensor_quality_metadata.sql`, `ai-service\requirements.txt`, `simulator-worker\requirements.txt` present; `backend\.env` is absent (expected in repo/test mode, requires env vars if running live `spring-boot:run`). |
| Frozen Model C Artifacts | `VERIFIED` | All 5 artifact files under `ai-service\artifacts\model_c\*` verified against expected SHA-256 hashes. |
| Phase 3A–3C.1 Reports & Evidence | `VERIFIED` | All Phase 3A, 3A.1, 3B, 3C, and 3C.1 QA reports present in `docs\qa\`; all 10 Phase 3C.1 screenshots present in `docs\qa\evidence\phase3c1\`. |

---

## 2. Detailed Verification Results

### 2.1 Workspace & Git State
- **Working Directory:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team`
- **Protected Read-Only Prototype:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense` (`True`)
- **Branch:** `stage4/continuous-monitoring-simulator`
- **HEAD:** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- **Working Tree:**
  - `git diff --check`: exited `0` (no whitespace/conflict markers)
  - `git status --short`: 28 modified tracked files (`M`) and 16 untracked paths (`??`), including `V7__phase3a_late_data_and_backfill.sql`, `V8__phase3c_sensor_quality_metadata.sql`, `sensor_quality.py`, Phase 3A–3C tests, and `docs/qa/` artifacts.

### 2.2 Python Environment
- **Interpreter:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense\.venv\Scripts\python.exe` (`Python 3.14.10`)
- **Verified Package Versions:**
  - `numpy`: `2.5.3`
  - `pandas`: `3.0.5`
  - `scipy`: `1.18.1`
  - `scikit-learn`: `1.9.1`
  - `fastapi`: `0.163.1`
  - `pytest`: `9.1.1`
  - `playwright`: `1.65.2`

### 2.3 Java, Maven, Node.js & Frontend
- **Java:** `openjdk version "21.0.13" 2026-10-20 LTS` (Eclipse Adoptium `Temurin-21.0.13+9`)
- **Maven Wrapper:** `backend\mvnw.cmd` (`Apache Maven 3.10.1`)
- **Node.js / npm:** `v26.13.1` / `11.20.0`
- **Frontend Dependencies:** `frontend\package.json` (`True`), `frontend\node_modules` (`True`)

### 2.4 PostgreSQL, Host Services & Application Ports
- **PostgreSQL Binaries:** `psql`, `initdb`, `postgres`, `pg_ctl` all report `(PostgreSQL) 19.0`
- **Temporary Directory:** `%TEMP%` (`True`)
- **Host Services (Untouched):**
  - `PEMHTTPD-x64`: `Running`
  - `postgresql-x64-19`: `Stopped`
- **Application Ports:** `8081`, `8090`, `8095`, `5173` all report `IN_USE=False` (free for isolated test/live runs).

### 2.5 Configuration & Migration Files
- `backend\.env.example`: `True`
- `backend\.env`: `False` *(Limitation: absent locally; `application-test.properties` provides test defaults, while live `spring-boot:run` requires supplying `DB_PASSWORD`, `INGESTION_API_KEY`, etc. via process environment or a local git-ignored `.env`)*
- `application.properties`: `True`
- `application-test.properties`: `True`
- `V7__phase3a_late_data_and_backfill.sql`: `True`
- `V8__phase3c_sensor_quality_metadata.sql`: `True`
- `ai-service\requirements.txt`: `True`
- `simulator-worker\requirements.txt`: `True`
- `frontend\package.json`: `True`

### 2.6 Frozen Model C (`phase7_model_c:1.0.0`) SHA-256 Hashes
All 5 artifacts under `ai-service\artifacts\model_c\*` verified:
- `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`
- `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`
- `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`
- `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`
- `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714`

### 2.7 Phase 3A–3C.1 Reports & Evidence
- **QA Reports in `docs\qa\`:**
  - `SOMNISENSE_PHASE_3A_SENSOR_CONTRACT.md`
  - `SOMNISENSE_PHASE_3A_IMPLEMENTATION_REPORT.md`
  - `SOMNISENSE_PHASE_3A_REGRESSION_TEST_REPORT.md`
  - `SOMNISENSE_PHASE_3A_1_CLOSURE_AUDIT.md`
  - `SOMNISENSE_PHASE_3A_1_CONCURRENCY_TEST_REPORT.md`
  - `SOMNISENSE_PHASE_3B_THRESHOLD_RATIONALE.md`
  - `SOMNISENSE_PHASE_3B_SENSOR_QUALITY_ENGINE_REPORT.md`
  - `SOMNISENSE_PHASE_3B_SIGNAL_QUALITY_TEST_REPORT.md`
  - `SOMNISENSE_PHASE_3C_UI_AND_API_CONTRACT.md`
  - `SOMNISENSE_PHASE_3C_IMPLEMENTATION_REPORT.md`
  - `SOMNISENSE_PHASE_3C_SCORE_CONSISTENCY_TEST_REPORT.md`
  - `SOMNISENSE_PHASE_3C_1_LIVE_BROWSER_VALIDATION_REPORT.md`
- **Phase 3C.1 Playwright Screenshots (`docs\qa\evidence\phase3c1\`):**
  - All 10 PNGs (`01_dashboard_empty_desktop.png` through `10_patient_details_historical_null_desktop.png`) verified present.

---

## 3. Conclusion

The SOMNISENSE development environment, toolchain, dependencies, frozen Model C artifacts, and Phase 3A–3C.1 working-tree state survived the Antigravity account switch intact. No repair actions are required before starting **Phase 3A.2** (only remember to pass required runtime environment variables if launching live `spring-boot:run`, since `backend\.env` is absent).
