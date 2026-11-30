# SOMNISENSE — Phase 4.2B API & Security Verification Report

**Date:** 2026-11-29  
**Phase:** 4.2B (Controlled Frontend Integration)  

---

## 1. Frontend-to-Backend API Contract Alignment

Every client method in `frontend/src/services/` and `frontend/src/features/monitoring/` was verified against the Spring Boot controllers in `SomniSense_Team` and tested live against the running backend (`:8081` during isolated E2E) and `222` JUnit integration tests:

| Frontend Call | Spring Boot Endpoint | Query / Payload Verification | Verified Status |
| --- | --- | --- | --- |
| `getPatientOverview(id, { skipHistory: true })` | `GET /api/v1/patients/{id}`, `GET /api/v1/sessions`, `GET /api/v1/sessions/{sid}/readings/latest`, `GET /api/v1/sessions/{sid}/predictions/latest`, `GET /api/v1/sessions/{sid}/simulation` | Eliminates duplicate page-0 reading/prediction fetch on mount while preserving default full behavior when `skipHistory` is omitted (`services.test.js`) | **PASS** (Unit + Live E2E) |
| `loadReadingHistory(sid)` & `useLiveMonitoring` poll | `GET /api/v1/sessions/{sid}/readings?from=...&page=0&size=1000` | `@Max(1000)` matches `READING_PAGE_SIZE = 1000`; `from` shifted back `READING_OVERLAP_MS = 180_000` (`180s`) to capture bounded late/backfill arrivals within Phase 3A.2 horizon without gaps; deduplicated by immutable ID (`mergeById`) | **PASS** (Unit + Live E2E) |
| `loadPredictionHistory(sid)` & poll | `GET /api/v1/sessions/{sid}/predictions?page=0&size=100` (init) / `size=20` (poll) | `@Max(100)` honored; response `sensorQuality` (`SensorQualityInfo`) normalized via `normaliseSensorQuality()` without inventing V8 fields when `null`; updated revisions replace cleanly via `mergeById` | **PASS** (Unit + Live E2E) |
| `getDevice(deviceId)` | `GET /api/v1/devices/{deviceId}` | URL-encoded path param; permits both `ADMIN` & `OPERATOR` (`DeviceController`); `.catch(() => {})` protects page if optional detail unavailable | **PASS** (Unit + Live E2E) |
| `startSession`, `endSession`, `cancelSession` | `POST /api/v1/sessions`, `.../end`, `.../cancel` | `deviceAssignmentId` supplied from `overview.patient.currentDevice.assignmentId`; CSRF token auto-attached by `httpClient.js`; polling stops immediately upon `ENDED`/`CANCELLED` | **PASS** (Unit + Live E2E) |
| `startSimulation`, `pause`, `resume`, `stop` | `POST /api/v1/sessions/{sid}/simulation/{start,pause,resume,stop}` | 404 when no simulation run exists handled cleanly as `null`; `lastStep` & `workerGeneration` rendered in UI (`step 65`, `gen #2` observed live) | **PASS** (Unit + Live E2E) |

---

## 2. Authentication, CSRF & RBAC Live Verification

Executed against a running isolated PostgreSQL 19 + Spring Boot (`http://localhost:8081`) + React (`http://localhost:5173`, `VITE_USE_MOCK_API` unset) stack in headless Chromium:

| Security Control | Probe / Workflow Executed | Observed Result | Verdict |
| --- | --- | --- | --- |
| **Unauthenticated Denial** | `GET http://localhost:8081/api/v1/dashboard/summary` without session cookie; navigating unauthenticated Chromium to `/patients` | API returned `401`; Chromium redirected cleanly to `/login` saving intended destination | **PASS** |
| **CSRF Enforcement** | `POST http://localhost:8081/api/v1/sessions` with `Content-Type: application/json` and no session/XSRF token; live `POST` calls from authenticated Chromium (`X-XSRF-TOKEN`) | Missing-CSRF `POST` rejected with `403`; authenticated browser writes with `XSRF-TOKEN` + `X-XSRF-TOKEN` succeeded (`200`/`201`) | **PASS** |
| **RBAC Separation (`ADMIN` vs `OPERATOR`)** | Authenticated `ADMIN` (`p42b_admin`) queried `GET /api/v1/users?page=0&size=5`; newly provisioned `OPERATOR` (`op_phase42b`, server-issued `temporaryPassword`) signed in via `/login` UI and queried `GET /api/v1/users?page=0&size=5` | `ADMIN` returned `200`; `OPERATOR` returned `403` | **PASS** |
| **Cookie & Origin Alignment** | Served frontend on `http://localhost:5173` and backend on `http://localhost:8081` (`SameSite=Lax`, `HttpOnly`) | Session cookie persisted cleanly across page transitions (`0` unexpected 401 after login; `0` 5xx responses) | **PASS** |

---

## 3. Production Mock-Data & Secret-Isolation Audit

- **`apiConfig.js` live default:** Confirmed `useMockApi` evaluates `import.meta.env?.VITE_USE_MOCK_API === 'true'`. During live Chromium E2E (`VITE_USE_MOCK_API` omitted from Vite environment), zero `.mock-pill` indicators rendered and the login page displayed `Staff access only · Live backend`.
- **Production Bundle (`frontend/dist`) Scan:** After `npm run build`, scanned every `.js`, `.css`, and `.html` asset in `frontend/dist/`:
  - `SomniDemo123` (mock credential string): **0 hits**
  - `8090` (AI sidecar port): **0 hits**
  - `8095` (Simulator port): **0 hits**
  - `5432` / `postgres`: **0 hits**
  - `INGESTION` / `AI_SERVICE` / `SIM_WORKER`: **0 hits**
  - `http://localhost:8080/api/v1`: **1 hit** (default API base URL in `apiConfig.js`)
