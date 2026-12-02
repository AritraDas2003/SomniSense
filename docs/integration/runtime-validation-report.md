# Runtime validation report (Section 12 and plan completion)

**Date:** 2 December 2026
**Code:** branch `feature/live-monitoring-ui`, with the frontend Sections 1 to 11, the Docker files, and the review and report features added on 2 December (uncommitted working folder).

This report says only what was run. Simulated results show that the **software workflow** works end to end. They do **not** show hardware compatibility, that the model generalises, or clinical validity.

## 1. Result

| Area | Status |
| --- | --- |
| Browser E2E, native setup (5 suites) | **Passed**, exit code 0 |
| Browser E2E, Docker Compose (same 5 suites, rebuilt backend image) | **Passed**, exit code 0 |
| Backend tests | **Passed**, 212 of 212 |
| AI service tests | **Passed**, 7 of 7 (code unchanged) |
| Simulator tests | **Passed**, 10 of 10 (code unchanged) |
| Frontend tests | **Passed**, 114 of 114 (29 files) |
| Frontend lint and build | **Passed** |
| Docker image build from scratch (`--no-cache`) | **Not verified** |
| Postman collections | **Not updated or run** (they do not cover the new endpoints) |

## 2. The plan, module by module

| # | Module | Status |
| --- | --- | --- |
| 1 | Foundation and app shell | Done |
| 2 | Authentication and account | Done: login, logout, session expiry, **change password** (added) |
| 3 | Dashboard and patient list | Done |
| 4 | Device inventory and registration | Done |
| 5 | Patient management | Done (registration, profile, contact, medical, status) |
| 6 | Assignment and sessions | Done |
| 7 | Live monitoring workspace | Done |
| 8 | Simulator controls | Done, inside the monitoring workspace (no separate Simulator page) |
| 9 | Event review | **Done** (added): saved reviews, review queue page |
| 10 | Session history and reports | **Done** (added): server-built session report, JSON download, print / save as PDF |
| 11 | Staff management (Admin) | Done |
| 12 | End-to-end testing | Done for the software workflow, with the gaps in section 8 |

## 3. What was added on 2 December

### Backend (approved: migration V7)
- **`V7__prediction_reviews.sql`**: `reviewed_by`, `reviewed_at`, `review_note` on `predictions`, with a foreign key to `users`, a check that both reviewer and time are set together, a check that only `NEEDS_REVIEW` windows can carry a review, and two partial indexes for the queue.
- **Review endpoint** `POST /api/v1/sessions/{sessionId}/predictions/{predictionId}/review`: optional `note` (up to 1000 characters). The server records who and when. Only `NEEDS_REVIEW` windows can be reviewed (`409 PREDICTION_NOT_REVIEWABLE`). Repeating it returns the existing review and keeps the first reviewer. Each new review is audited (`PREDICTION_REVIEWED`, without the note). **The model's class, score, status and quality are never changed.** The prediction entity stays append-only: the review columns are written once by a dedicated statement.
- **Review queue** `GET /api/v1/prediction-reviews` (`status` PENDING / REVIEWED / ALL, `patientId`, `from`, `to`, paging).
- **Session report** `GET /api/v1/sessions/{id}/report`: session, patient (code, name, alias, source only), device, simulator settings, reading totals with missing counts, a one-minute reading series, every model window with its review, and a window summary. No schema change. Audited as `SESSION_REPORT_GENERATED`. No contact details, date of birth or medical notes.
- Prediction responses now carry `reviewStatus`, `reviewedBy`, `reviewedAt`, `reviewNote`. The dashboard's "needs review" count and the patient list status treat a reviewed window as reviewed.
- 11 new backend tests (review: 8, report: 3). One existing test was updated: the migration-history check now requires V1 to V6 in order and allows later migrations.

### Frontend
- **Account page** `/account` (profile menu → Account & password): current password, new password (12 to 72 characters), confirmation; wrong current password shown on its field; this session stays signed in.
- **Review in the monitoring workspace**: a flagged window shows an optional note and **Mark as reviewed**; reviewed windows show who and when.
- **Event Review page** `/alerts` (new sidebar item): pending / reviewed / all, paging, patient filter by link, review dialog with note, links to the report and the workspace.
- **Session report page** `/sessions/:id/report`: details, reading totals with missing counts, SpO₂ and heart-rate charts with gaps, model window timeline and list, disclaimer, **Download JSON**, **Print / Save as PDF** (printing shows every window; the app shell is hidden). Linked from the session list and session details.
- Dashboard link now opens Event Review. Mock mode shows these features as unavailable instead of faking them.
- New tests: account, review queue, report, review/report/password services, review in the workspace.

### Browser test
- **`stage12_review_report_account_e2e.py`** (new, added to the launcher): creates an operator, changes the password in the UI (wrong current password refused, old password stops working, session survives), starts a simulated severe-OSA session, waits for real flagged windows, reviews one in the queue with a note and one in the workspace, checks the stored review and that the model output is unchanged, ends the session, then checks the report page against the report API, the JSON download, and that printing hides the app shell.

## 4. Earlier fixes (Section 12 blocker)
The failing "prediction history" check was a **test fault**: the heading and class legend render before any prediction exists, so the test's waits passed immediately. Tests were corrected to wait for real rows and to match the current end/cancel dialogs, the "Pending" badge and the exact "Username" label; the launcher now starts the backend with `.\\mvnw.cmd`; `button.jsx` got a lint exception for the standard shadcn `buttonVariants` export. No production behaviour was changed by those fixes.

## 5. Native browser run
Launcher `scripts/qa/run_stage4d_e2e.ps1` on an isolated PostgreSQL (port 55432): `stage4d_full_stack_e2e.py`, `stage12_auth_patient_e2e.py`, `stage12_device_enrollment_e2e.py`, `stage12_staff_history_e2e.py`, `stage12_review_report_account_e2e.py`. All passed on the final run (exit code 0). One earlier run of the new suite failed only because its script sent a bodiless POST without a CSRF token; the script was fixed. After the run the application ports were free and no temporary database remained.

## 6. Docker Compose
- Docker Desktop engine 29.7.2, Compose v5.3.1.
- The backend image was **rebuilt** from the local build cache (no downloads) so it contains migration V7 and the new endpoints. The AI, simulator and frontend images are the existing ones (their sources are mounted into the containers).
- Started with `docker compose up -d --no-build --pull never --wait`, with a throwaway database volume so the real `somnisense_postgres_data` volume was not touched. All five services became healthy and Flyway applied the migrations on the new database.
- The same five browser suites then passed against `http://localhost:5173` and `http://localhost:8081` (exit code 0).

## 7. Environment
Windows 11, Java 21, Python 3.12, Node 24, PostgreSQL 18 (isolated cluster on port 55432, plus PostgreSQL in Docker). The PostgreSQL on port 5432 was not used.

## 8. Known gaps and limits
- **Not run or not updated:** the Postman collections (new endpoints are not in them), any hardware or physical-sensor path.
- **Not tested:** restarting or losing a service during a session, long sessions, many users, two reviewers saving the same window at the same moment (the database statement is guarded, but there is no concurrency test), other browsers (only Chromium), keyboard and screen-reader accessibility, mobile layout of the new pages.
- **Not built, by design or because there is no backend feature:** a separate Simulator page (the controls are in each patient's workspace), alert thresholds or an alerts table, and a server-made PDF file (the report is JSON, printed by the browser).
- **Ports:** Docker publishes the backend on host port 8081. A natively started backend uses 8080 unless `SERVER_PORT` is set, so the frontend needs `VITE_API_BASE_URL` for native runs (see `frontend/README.md`).
- The suites update the five screenshots in `docs/integration/evidence/` each time they run.
- Model scores are not calibrated probabilities. Results on simulated signals say nothing about real patients.

## 9. How to repeat

Native (needs PostgreSQL, Python packages and Playwright; see `scripts/qa/requirements.txt`):

```powershell
$env:SOMNISENSE_E2E_DB_PASSWORD = "<your PostgreSQL password>"
.\scripts\qa\run_stage4d_e2e.ps1
```

Docker:

```powershell
docker compose up --build
```

then run the five scripts in `scripts/qa` with `E2E_FRONTEND_URL=http://localhost:5173`, `E2E_BACKEND_URL=http://localhost:8081`, and the admin credentials from your `.env`.

## 10. Status
Every module of the frontend plan is built and verified against the real backend, AI service and simulator, natively and on Docker, with the gaps in section 8 listed and no claim beyond software workflow integration.
