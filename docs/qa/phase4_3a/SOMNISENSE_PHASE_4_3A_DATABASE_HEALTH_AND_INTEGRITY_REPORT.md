# SOMNISENSE — Phase 4.3A Database Health & Integrity Report

**Date:** 2026-11-29  
**Phase:** 4.3A  
**Overall Verdict:** **PASS**

---

## 1. All 11 Post-Remediation Runtime & End-to-End Checks (Verified Live in Containers)

| # | Check Requirement | Verification Evidence | Result |
| --- | --- | --- | --- |
| 1 | PostgreSQL starts and remains healthy (`>=60s`) | `somnisense-postgres-1` held `healthy` for `62s` (`RESTART_COUNT=0`), `pg_isready` accepting connections, preserved across `stop`/`start` | **VERIFIED** |
| 2 | Backend starts and connects to PostgreSQL | `somnisense-backend-1` connected to `jdbc:postgresql://postgres:5432/somnisense_db`, `BackendApplication` started (`5.079s`), `healthy` | **VERIFIED** |
| 3 | Flyway migrations `V1`–`V8` execute cleanly | `flyway_schema_history` has 8 rows (`version` `1`..`8`, all `success = t`), zero errors on initial startup or restart | **VERIFIED** |
| 4 | AI service starts and becomes healthy | `somnisense-ai-service-1` `healthy` (`GET /internal/ai/ready` `200 OK`); in-container `sha256sum` matches all 5 frozen Model C artifacts | **VERIFIED** |
| 5 | Simulator worker starts and becomes healthy | `somnisense-simulator-worker-1` `healthy` (`GET /internal/sim/ready` `200 OK`) | **VERIFIED** |
| 6 | Frontend starts and serves application | `somnisense-frontend-1` `healthy` on `127.0.0.1:8088` (`/healthz` `200`, Chromium UI loaded cleanly with `0` console/page/5xx errors) | **VERIFIED** |
| 7 | Auth, CSRF, and RBAC work through Nginx | Verified `401` unauth, `403` missing CSRF, `/internal/*` `404` at Nginx, initial admin login, `ADMIN` `200` / `OPERATOR` `403` on `/api/v1/users`; all browser calls routed to `localhost:8088` | **VERIFIED** |
| 8 | Simulator readings enter PostgreSQL | Started `severe_osa` scenario on `Docker-Sim-966500` (`PT-UBAPY9YJ`); persisted `66` rows in `sensor_readings` | **VERIFIED** |
| 9 | Model C predictions are generated | First 60s window evaluated cleanly (`predictions = 1`, `98.2%` Apnea event) | **VERIFIED** |
| 10 | SQE metadata reaches the frontend | Chromium `AI Analysis` tab displayed `phase3b_sqe:1.0.1`, `TRUSTWORTHY (SpO2: VALID, HR: VALID)`, `Valid signal`, `Trustworthy signal`, and `Model score (uncalibrated)` ([container_ai_analysis_sqe.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase4_3a/container_ai_analysis_sqe.png)) | **VERIFIED** |
| 11 | Data persists after ordinary shutdown & restart | `stop.ps1` -> `start.ps1 -NoBuild`: persisted `users=2`, `patients=1`, `sessions=1`, `readings=66`, `predictions=1`, `persistenceVerified=true` ([container_after_restart_persisted.png](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/phase4_3a/container_after_restart_persisted.png)) | **VERIFIED** |

---

## 2. Regression & Integrity Gate Verification

- **Git State:** Branch `stage4/continuous-monitoring-simulator`, `HEAD` `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`; `.env.docker` confirmed git-ignored (`git check-ignore -v .env.docker` exit `0`).
- **Model C (`phase7_model_c:1.0.0`) Hashes (Host + Inside `somnisense-ai-service-1`):**
  - `feature_schema.json`: `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`
  - `inference.py`: `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`
  - `model_c_pipeline.joblib`: `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`
  - `model_manifest.json`: `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`
  - `model_metadata.json`: `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714`
- **SQE Versions:** `QUALITY_ENGINE_VERSION = "phase3b_sqe:1.0.1"` active; `LEGACY_QUALITY_ENGINE_VERSION = "phase3b_sqe:1.0.0"` preserved.
- **Database Schema & Docker Resources:** Flyway `V1`–`V8` untouched; network `somnisense_somnisense-net` and volume `somnisense_postgres_data` intact; host port `8080` / protected host services untouched; original read-only `SomniSense` prototype untouched.

---

## 3. Remaining Limitations & Operational Note

1. **Test Records in Container Volume:** The running `somnisense_postgres_data` volume retains the two synthetic accounts (`admin`, `op_docker_*`) and one synthetic test patient (`Docker-Sim-966500`) created during verification; this demonstrates live persistence cleanly.
2. **Legacy Anonymous Volume Note:** The original pre-fix failed `somnisense-postgres-1` container (`9812862b...`) created one orphaned anonymous Docker volume (`d432ce79...`) prior to fixing `compose.yaml`. Because `docker compose down -v` and `docker volume prune` were strictly prohibited, that inert unused anonymous volume may remain listed in `docker volume ls` and can be left alone or removed manually by ID if desired, without touching `somnisense_postgres_data`.
