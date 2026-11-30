# SOMNISENSE — Phase 3C.1 Live Browser Validation Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3C-1-LIVE-E2E-REPORT |
| **Date** | 2026-11-27 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Branch / Base HEAD** | `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Phase 3C Closure Verdict** | **`PHASE 3C FULLY CLOSED`** |

---

## 1. Test Environment & Live Stack

- **Database:** Isolated ephemeral `%TEMP%` PostgreSQL 19.0 cluster (`somnisense_e2e_db`, ephemeral `127.0.0.1` port, Flyway `V1`–`V8` migrated cleanly); host `postgresql-x64-19` stayed `Stopped` and `PEMHTTPD-x64` (`8080`) stayed `Running`.
- **Services Launched:** `ai-service` (`127.0.0.1:8090`), `simulator-worker` (`127.0.0.1:8095`), Spring Boot (`127.0.0.1:8081`), React/Vite (`127.0.0.1:5173`, `VITE_USE_MOCK_API=false`).
- **Browser Engine:** Headless Playwright Chromium across `1440x900` (Desktop), `820x1180` (Tablet), and `390x844` (Mobile).
- **Teardown:** All child processes and temp PG directory cleaned up cleanly (`8081`, `8090`, `8095`, `5173` released).

---

## 2. Live Browser E2E Results

| Area | Verified Scenarios | Result |
|---|---|---|
| **A. Auth, CSRF & RBAC** | Unauthenticated `/dashboard` -> `/login`; `ADMIN` login/logout; `403` when `X-XSRF-TOKEN` omitted; `ADMIN` creates `OPERATOR` (`temporaryPassword`); `OPERATOR` login views dashboard and gets `403` on `/api/v1/users`; cookie clear -> `/patients` redirects to `/login` | **PASS** |
| **B. Dashboard** | Empty state (`No active monitoring sessions`); active sessions showing `49.9999%` (`Normal`, `Trustworthy signal`), `Rejected / Integrity failure`, `14.5%` (`Valid signal`), and `"Model score (uncalibrated). This value is not a calibrated probability of sleep apnea and is not a diagnosis."` | **PASS** |
| **C. Prediction Boundary** | `0.499999` `NORMAL` renders `49.9999%` (never `50.0%`); `0.500000` & `0.500001` `APNEA_EVENT` render `50.0%` (`Needs review`) | **PASS** |
| **D. Sensor-Quality Rendering** | `TRUSTWORTHY`, `DEGRADED_UNCERTAIN` (`Uncertain quality`), `SENSOR_INTEGRITY_FAILURE` (`Integrity failure`), `INSUFFICIENT_EVIDENCE` (`Insufficient signal`), readable reason `"SpO2 channel flatline suspected · Both channels frozen simultaneously"`, `SpO2: VALID, HR: VALID`, `phase3b_sqe:1.0.0`; rejected windows never show `NORMAL` or `APNEA_EVENT` | **PASS** |
| **E. Historical & Patient Details** | Historical pre-3C prediction (`sensorQuality: null`) displays `14.5%` & `Valid signal` without fabricating `phase3b_sqe:1.0.0`; `"Model output only. This is not a diagnosis."` visible | **PASS** |
| **Responsive Layout** | `scrollWidth === innerWidth` (`1440/1440`, `820/820`, `390/390`) on Dashboard & Patient Details; no clipped text or overlapping badges | **PASS** |
| **Console & JS Errors** | `0` JS/React runtime errors, `0` uncaught `pageerror`s *(10 expected `401` `/auth/me` probes + 2 expected `404` no-simulation probes logged)* | **PASS** |

---

## 3. Evidence Screenshots (`docs/qa/evidence/phase3c1/`)

1. `01_dashboard_empty_desktop.png`
2. `02_dashboard_operator_desktop.png`
3. `03_dashboard_active_desktop_1440x900.png`
4. `04_dashboard_active_tablet_820x1180.png`
5. `05_dashboard_active_mobile_390x844.png`
6. `06_patient_details_boundary_desktop_1440x900.png`
7. `07_patient_details_quality_desktop_1440x900.png`
8. `08_patient_details_tablet_820x1180.png`
9. `09_patient_details_mobile_390x844.png`
10. `10_patient_details_historical_null_desktop.png`

---

## 4. Regression & Integrity Summary

- **Frontend Checks (re-run in 3C.1):** Vitest `12/12` passed (`5` files, `4.30 s`), `eslint .` (`0` errors/warnings), `vite build` (MOCK, `785 ms`), and `vite build --mode production` (LIVE, `548 ms`) all exited `0`.
- **Previously Verified Phase 3C Suites:** `ai-service` (`18/18`), `simulator-worker` (`10/10`), `Spring Boot` (`212/212` on PG 19.0 with Flyway `V1`–`V8`, `V1`–`V7` untouched).
- **Model C SHA-256 Digests (`5/5` unchanged):**
  - `feature_schema.json`: `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`
  - `inference.py`: `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`
  - `model_c_pipeline.joblib`: `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`
  - `model_manifest.json`: `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`
  - `model_metadata.json`: `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714`
- **Remaining Program Blockers (Outside Phase 3C):** Phase 3A.1 fragmented multi-batch delivery backfill limit (`maxBackfillReevaluations=1`) and Phase 3D/3E external PSG validation & hardware bench testing remain open before hardware/clinical deployment.
