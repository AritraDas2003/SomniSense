# SOMNISENSE Phase 4.5 — Live Docker E2E & Browser UI Regression Report

**Audit Date:** 2026-11-30  
**Target Stack:** Containerised SOMNISENSE at `http://localhost:8088`  
**Gates Covered:** Gate E (Full Docker E2E) & Gate F (Multi-Viewport Browser UI)  
**Verdict:** **PASS**

---

## 1. End-to-End Docker Stack Verification (Workstream E)

Executed headlessly with Chromium (Playwright `1.65.2`) against the running five-container stack (`http://localhost:8088`), stored in [`docker_e2e_browser_report.json`](../evidence/phase4_5/docker_e2e_browser_report.json):

| E2E Requirement | Observed Result |
|---|---|
| Unauthenticated `/dashboard` redirect & unauth API | Redirected to `/login`; `GET /api/v1/patients` -> **`401`** |
| Missing CSRF token on `POST /api/v1/sessions` | Blocked with **`403`** |
| Valid `ADMIN` UI Login & RBAC Segregation | Login succeeded (`200`); temp `OPERATOR` created (`201`) allowed `GET /patients` (`200`), blocked on `GET /users` (`403`) & `POST /users` (`403`), immediately invalidated (`401`) on deactivation (`200`) |
| Patient & Device Provisioning via UI/API | Created `PT-7FFKPP9W` (`QA45-E2E-162744`) via `/patients/new`, registered & assigned `DEV-QA45-162744`, verified visible on `/patients` and `/devices` |
| Session Start -> Simulator -> Ingestion -> PG -> Model C -> SQE -> UI | Started `SES-20261130-Z7PR6D` & `severe_osa` simulator; streamed live SpO2/HR readings into PostgreSQL; Model C evaluated `60s` window (`Apnea event`, uncalibrated score `98.2%`, `NEEDS_REVIEW`, `TRUSTWORTHY (SpO2: VALID, HR: VALID)`, `phase3b_sqe:1.0.1`) and rendered on `AI Analysis` tab |
| Session End & Polling Stop Proof | Clicked `End monitoring` -> confirmed `End session` -> status `ENDED`; **`0` polling requests** during subsequent `6.5s` observation window |
| Logout & Route Re-Protection | Signed out via UI -> redirected to `/login`; `/patients` navigation redirected back to `/login` |
| Runtime Telemetry | `pageErrors = 0`, `consoleErrors = 0`, `unexpectedHttpErrors = 0`, `secretLeaksInNetworkPayloads = 0` |

### QA Records Left Non-Destructively in Database (Original Demonstration Records Untouched)

Per database protection rules, no records were deleted and original `PT-UBAPY9YJ` (`SES-20261129-LS8LH9`) remained completely unaltered:
- Post-E2E DB totals: `users=6` (original `2` + deactivated QA operator accounts), `patients=4` (original `PT-UBAPY9YJ` + interrupted/final QA45 synthetic patients `QA45-E2E-*`, including verified `PT-7FFKPP9W`), `sessions=3`, `readings=271`, `predictions=10`.

---

## 2. Multi-Viewport Browser & Theme Regression (Workstream F)

Screenshots saved safely in [`docs/qa/evidence/phase4_5/screenshots/`](../evidence/phase4_5/screenshots) without secrets or credentials:

| Route / Screen | Viewport | `scrollWidth <= innerWidth` | Result & Observations | Screenshot |
|---|---|---|---|---|
| `/login` | Desktop `1440×900` | — | Clean split layout, disclaimer present | [`01_login_desktop.png`](../evidence/phase4_5/screenshots/01_login_desktop.png) |
| `/dashboard` | Desktop `1440×900` | `1440 <= 1440` (`overflow: false`) | Clean KPI cards & table alignment | [`02_dashboard_desktop.png`](../evidence/phase4_5/screenshots/02_dashboard_desktop.png) |
| `/patients/:id` (`AI Analysis`, Light) | Desktop `1440×900` | — | Timeline, highlighted chart window & SQE panel clean | [`03_patient_ai_light_desktop.png`](../evidence/phase4_5/screenshots/03_patient_ai_light_desktop.png) |
| `/patients/:id` (`AI Analysis`, Dark) | Desktop `1440×900` | `1440 <= 1440` (`overflow: false`) | `dark` class active; readable dark contrast | [`04_patient_ai_dark_desktop.png`](../evidence/phase4_5/screenshots/04_patient_ai_dark_desktop.png) |
| `/patients/:id` (`Overview`, Light) | Tablet `820×1180` | `820 <= 820` (`overflow: false`) | Zero horizontal overflow across cards & charts | [`05_patient_overview_tablet.png`](../evidence/phase4_5/screenshots/05_patient_overview_tablet.png) |
| `/patients/:id` (`Overview`, Light) | Mobile `390×844` | `390 <= 390` (`overflow: false`) | Document width clean; minor low-severity cosmetic note: `Session & Device` tab button reaches `right: 393px` inside its horizontally scrollable tablist | [`06_patient_overview_mobile.png`](../evidence/phase4_5/screenshots/06_patient_overview_mobile.png) |

Drawer/sheet behavior (`Patient info` open + `Escape` close), `Trends & Signals`, and `Session & Device` tabs all functioned without console or page errors.
