# SOMNISENSE — Phase 4.2A Integration Compatibility Matrix & Selective Porting Plan

**Document Date:** 2026-11-29  
**Audit Scope:** Compatibility between remote `origin/feature/live-monitoring-ui` (`015e9de7e165ca80b013a530e524f481f291ad58`) and local `SomniSense_Team` (`stage4/continuous-monitoring-simulator` @ `63c0b30` + local uncommitted Phase 3A–4.1 implementation)  
**Primary Authoritative Baseline:** Local `SomniSense_Team` (Flyway `V1`–`V8`, Model C `v1.0.0`, SQE `phase3b_sqe:1.0.1`, Phase 3A.2 bounded backfill, Phase 3C/4.1 UI guards)

---

## 1. Compatibility Matrix Overview

| Subsystem | Local State (`SomniSense_Team`) | Remote State (`feature/live-monitoring-ui`) | Compatibility Verdict | Action Required in Phase 4.2B |
| --- | --- | --- | --- | --- |
| **Auth & CSRF (`SecurityConfig`, `httpClient`, `authService`)** | HttpOnly cookie session + `XSRF-TOKEN`/`X-XSRF-TOKEN`, `SameSite=Lax`, 401/403 retry | Unchanged `httpClient.js` & `authService.js`; uses `localhost:8080/api/v1` | **COMPATIBLE** | Preserve unchanged; keep `VITE_API_BASE_URL` on `localhost` for dev |
| **CORS & Proxy (`CorsConfig`, `application.properties`, `vite.config.js`)** | Allows `http://localhost:5173,http://127.0.0.1:5173` with credentials | No `server.proxy`; default `http://localhost:8080/api/v1` | **COMPATIBLE (Dev)** / Needs config for reverse-proxy prod | Keep `apiConfig.js`; configure `VITE_API_BASE_URL` when deploying behind reverse proxy |
| **Mock vs Live Default (`apiConfig.js`)** | `useMockApi = undefined \|\| 'true'` (mock by default) | `useMockApi = configuredMockMode === 'true'` (live API by default) + `.env.example` | **UPGRADE RECOMMENDED** | **Adopt** live-by-default switch + check any Phase 3C.1 Playwright harness env vars |
| **Telemetry & Readings API (`ReadingController`)** | `GET /sessions/{id}/readings` (`from`, `to`, `page`, `size<=1000`), `.../latest` | `useLiveMonitoring` sends `size=1000`, `from=ISO` (30s overlap), `page=0..21` | **COMPATIBLE (with caveat)** | Increase `READING_OVERLAP_MS` from `30_000` to `>=180_000` (or keep within Phase 3A.2 backfill horizon) during hardening |
| **Predictions & SQE (`PredictionController`, `PredictionResponse`, `SensorQualityInfo`)** | Returns `sensorQuality` (`overallStatus`, `spo2Status`, `hrStatus`, `reasonCodes`, `qualityEngineVersion`, `summary`) + `BigDecimal(7,6)` score + `size<=100` | Polls `size=100` (init) / `size=20` (poll); drops `sensorQuality` in `toPrediction()`; omits `UNCALIBRATED_SCORE_NOTE` & sub-threshold score guard | **PARTIAL / REGRESSION** | **Enrich `monitoringData.js` & `PredictionDetails.jsx`** to retain `sensorQuality` and `predictionDisplay.js` (`formatConfidenceScore`, `formatQualityReasons`, `UNCALIBRATED_SCORE_NOTE`) |
| **Phase 3A.2 Bounded Backfill (`revision`, `backfillCount`)** | Updates existing `Prediction` row when delayed telemetry arrives (`<=180s`) | `mergeById()` replaces existing `item.id` when `JSON.stringify` differs | **COMPATIBLE** | Keep `mergeById` and `PREDICTION_PAGE_SIZE = 100` (polling `size=20` covers `200s` > `180s` backfill window) |
| **Session & Simulator Control (`SessionController`, `SimulationController`)** | Start/End/Cancel session; Start/Pause/Resume/Stop simulation; returns `lastStep`, `workerGeneration` | Calls identical endpoints; omits `lastStep` & `workerGeneration` display | **COMPATIBLE (Minor omission)** | Optionally render compact `lastStep` / `gen #` metadata inside `SimulatorControls.jsx` |
| **Patient & Device Detail (`PatientController`, `DeviceController`)** | `GET /patients/{id}`, `GET /devices/{id}` (`ADMIN` or `OPERATOR`) | Adds `getDevice(deviceId)` safely with `.catch(() => {})` fallback | **COMPATIBLE** | Adopt `getDevice()` in `deviceService.js` cleanly |
| **Global Theme & Styles (`index.css`, `App.css`, `monitoring.css`)** | Dark-only theme (`#141713` / `#b4ef55`), no light mode | Light/dark `.dark` OKLCH theme; `index.css` maps `--success` & `--warning` to blue chart hues; `App.css:553` broken amber icon; `App.css:2502+` dark hex | **CONFLICTING / DEFECTIVE** | Adopt toggle only after fixing `--success`/`--warning` semantic colors, `.summary-icon-amber`, and remaining 42 dark hex rules in `App.css` |
| **ESLint Compliance (`button.jsx`)** | Fixed (`export { Button }` -> `0` lint errors) | Exports `buttonVariants` (`1` lint error) | **CONFLICT** | Preserve local `button.jsx` (`export { Button }`) |
| **Backend / AI / SQE / DB / Model C** | Phase 3A.2 + SQE `1.0.1` + `V7`/`V8` + Model C `1.0.0` (222 + 22 tests) | 0 files touched | **100% CLEAN** | Zero remote backend/AI/DB files exist to merge |

---

## 2. File-by-File Conflict & Disposition Matrix

Every file touched by `feature/live-monitoring-ui` (`015e9de`) classified for Phase 4.2B:

### 2.1 Files Safe to Adopt Directly (or With Minor Polish)

| File | Disposition | Rationale & Required Adjustment |
| --- | --- | --- |
| `frontend/src/features/monitoring/monitoringConfig.js` | **ADOPT (Adapt constants/labels)** | Clean config; update `CLASS_CONFIG` / strings if uncalibrated note or SQE badge config needed |
| `frontend/src/features/monitoring/components/MonitoringCharts.jsx` | **ADOPT (Adapt colors)** | Well-tested Recharts sync + gap/availability timelines; verify `--success`/`--warning` CSS vars are true green/amber rather than blue |
| `frontend/src/features/monitoring/components/MonitoringInfoSheet.jsx` | **ADOPT AS-IS** | Clean accessible slide-over sheet (`Escape` + backdrop close, no invented data) |
| `frontend/src/features/monitoring/components/SimulatorControls.jsx` | **ADOPT + ENRICH** | Adopt clean controls; optionally preserve `simulation.lastStep` / `workerGeneration` chip from Phase 4.1 |
| `frontend/src/features/monitoring/monitoring.css` | **ADOPT (Verify tokens)** | Scoped under `.patient-monitoring-workspace`; check dependency on semantic `--success`, `--warning`, `--card`, etc. |
| `frontend/src/services/api/apiConfig.js` | **ADOPT AS-IS** | Critical fix: disables mock mode by default (`configuredMockMode === 'true'`). Verify Phase 3C.1 Playwright scripts pass `VITE_USE_MOCK_API=false` explicitly |
| `frontend/.env.example` | **ADOPT AS-IS** | Helpful developer reference, zero secrets |
| `frontend/src/services/deviceService.js` | **ADOPT AS-IS** | Cleanly adds `getDevice(deviceId)` (mock returns `null`) |
| `frontend/src/services/patientService.js` | **ADOPT AS-IS** | Cleanly adds `getSessionReadings`, `getLatestReadings`, `getSessionPredictions`, `getSimulation` |
| `frontend/src/App.jsx` | **ADOPT AS-IS** | Adds `sonner` `<Toaster position="top-right" richColors />` cleanly |

### 2.2 Files Requiring Careful Selective Merge (Local Phase 3C/4.1 Preservation Mandatory)

| File | Disposition | Local Behavior That MUST Be Preserved |
| --- | --- | --- |
| `frontend/src/pages/patients/PatientDetailsPage.jsx` | **MERGE / ADAPTER WRAPPER** | Keep local `sensorQuality` rendering, `formatQualityReasons()`, `formatConfidenceScore()` sub-threshold `<0.50` rounding guard, and `UNCALIBRATED_SCORE_NOTE` inside `PatientMonitoringWorkspace` + `PredictionDetails` |
| `frontend/src/features/monitoring/monitoringData.js` | **ADOPT + EXTEND** | Extend `toPrediction()` to retain `sensorQuality: prediction.sensorQuality || null` so Phase 3B/3C SQE metadata reaches `PredictionDetails.jsx` and `PatientMonitoringWorkspace.jsx` |
| `frontend/src/features/monitoring/components/PredictionDetails.jsx` | **ADOPT + EXTEND** | Integrate `formatConfidenceScore()`, `UNCALIBRATED_SCORE_NOTE`, `StatusBadge` for `sensorQuality.overallStatus`, `spo2Status`/`hrStatus`/`qualityEngineVersion`, `formatQualityReasons()`, and fix `<Check />` icon rendered on `ERROR`/`REJECTED` history items |
| `frontend/src/features/monitoring/useLiveMonitoring.js` | **ADOPT + HARDEN** | Consider widening `READING_OVERLAP_MS` from `30_000` to `180_000` (matching Phase 3A.2 backfill window) and optionally deduplicating initial `getPatientOverview()` page fetches |
| `frontend/src/test/PatientDetailsPage.test.jsx` | **MERGE TESTS** | Combine remote's 5 tests (first-window wait, score + no review button, `REJECTED` reason, 2s polling, simulator + cancel/end + stop polling) with assertions verifying `sensorQuality` / `UNCALIBRATED_SCORE_NOTE` & keep local `predictionDisplay.test.js` (`2` tests) |

### 2.3 Files Requiring Bug Fixes Before Adopting (or Explicit Rejection)

| File | Disposition | Specific Issues Blocking Direct Use |
| --- | --- | --- |
| `frontend/src/components/layout/AppLayout.jsx` + `main.jsx` + `index.css` + `App.css` | **DEFER / FIX BEFORE MERGE** | Adopting `index.css` + `App.css` as-is creates: (1) `.summary-icon-amber` solid blue square (`App.css:553-556`), (2) indistinguishable blue chart hues mapped to `--success`/`--warning` (`index.css:85-88`), and (3) 42 dark-mode hex colors in `App.css:2502-2672` causing near-invisible white-on-white empty text (`#dbe2d4`) and dark cards on white background in `DashboardPage`. Either isolate monitoring palette fixes cleanly AND fix `App.css`/`index.css` tokens, or keep theme refactor tracked explicitly in Phase 4.2B |
| `docs/SYSTEM_STATUS_AND_SETUP.md` & `frontend/README.md` | **DO NOT BLIND-COPY** | Remote `SYSTEM_STATUS_AND_SETUP.md` reflects `63c0b30` (`V1`–`V6`, 201 backend tests, 7 AI tests, 1 ESLint error). Must be regenerated/updated in Phase 4.2B to accurately reflect Phase 3A.2, SQE `v1.0.1`, `V1`–`V8`, Model C `1.0.0`, `0` lint errors, and our updated `222` backend / `22` AI test counts |
| `frontend/src/components/ui/button.jsx` | **KEEP LOCAL** | Remote did not modify it vs `63c0b30`, so keeping local preserves the Phase 4.1 `react-refresh/only-export-components` ESLint fix (`0` lint errors) |
| `frontend/src/components/common/StatusBadge.jsx` & `frontend/src/lib/predictionDisplay.js` & `frontend/src/pages/dashboard/DashboardPage.jsx` | **KEEP LOCAL** | Essential Phase 3C / 4.1 SQE statuses (`TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`) and uncalibrated score guard — zero remote changes conflict with them |

---

## 3. Detailed Contract Verification (`frontend` <-> Local Phase 4.1 `backend`)

| UI Action / Data Flow | Frontend Call (`patientService.js` / `deviceService.js`) | Backend Endpoint & Annotations | Payload / Param / Auth Compatibility |
| --- | --- | --- | --- |
| Load patient profile | `GET /patients/${patientId}` | `PatientController.get(@PathVariable UUID id)` | **PASS** — fields `id`, `patientCode`, `fullName`, `alias`, `dateOfBirth`, `gender`, `sourceType`, `status`, `currentDevice`, `activeSession`, `contact`, `medicalDetails`, `createdAt` match `toPatientView()` 1:1 |
| Fallback recent session | `GET /sessions?patientId=${id}&page=0&size=1` | `SessionController.list(...)` | **PASS** — returns `PageResponse<SessionResponse>` newest-first |
| Fetch device details | `GET /devices/${deviceId}` | `DeviceController.get(@PathVariable UUID id)` (`ADMIN`, `OPERATOR`) | **PASS** — `modelName`, `deviceCode`, `deviceType`, `enrollmentStatus` match `toDeviceView()` |
| Incremental & initial readings | `GET /sessions/${sid}/readings?from=...&page=...&size=1000` | `ReadingController.list(..., @Max(1000) int size)` | **PASS** — `@Max(1000)` matches `READING_PAGE_SIZE = 1000`; chronological order matches `toChartSeries()` |
| Latest readings snapshot | `GET /sessions/${sid}/readings/latest` | `ReadingController.latest(@PathVariable UUID sessionId)` | **PASS** — `sessionStatus`, `connectivityStatus`, `deviceLastSeenAt`, `latest`, `lastSpo2`, `lastHeartRate` match `MonitoringView` & `toDeviceView()` |
| Prediction history & polling | `GET /sessions/${sid}/predictions?page=...&size=100` (init) / `size=20` (poll) | `PredictionController.list(..., @Max(100) int size)` | **PARTIAL** — Schema & `@Max(100)` match, **but** remote `toPrediction()` ignores `sensorQuality` returned by local `PredictionResponse` |
| Simulator status & controls | `GET / POST /sessions/${sid}/simulation/{start,pause,resume,stop}` | `SimulationController.*` (`ADMIN`, `OPERATOR`) | **PASS** — 404 on `/simulation` handled gracefully in `fetchSimulationSafe()`; payload `{ scenarioId, cadenceHz, playbackSpeed, seed? }` matches `StartSimulationRequest` |
| Session lifecycle | `POST /sessions`, `POST /sessions/${sid}/end`, `POST /sessions/${sid}/cancel` | `SessionController.*` (`ADMIN`, `OPERATOR`) | **PASS** — CSRF auto-handled by `httpClient.js` |

---

## 4. Ordered Phase 4.2B Selective Integration Runbook (Do Not Execute in 4.2A)

1. **Snapshot Check & Pre-Integration Guard:** Confirm `SomniSense_Team` Model C hashes, `V1`–`V8`, and SQE `phase3b_sqe:1.0.1` remain clean.
2. **Adopt API & Service Layer:** Port `apiConfig.js` (live-by-default), `.env.example`, `deviceService.js` (`getDevice`), `patientService.js` (granular getters), `App.jsx` (`Toaster`), and `frontend/README.md`. Verify local `vite.config.js` / Phase 3C.1 scripts work with `VITE_USE_MOCK_API=false` default.
3. **Port Monitoring Feature Module With Phase 3C/4.1 Hardening:** Copy `frontend/src/features/monitoring/**` into workspace, immediately updating:
   - `monitoringData.js`: retain `sensorQuality` in `toPrediction()`; align `READING_OVERLAP_MS` in `useLiveMonitoring.js` to cover Phase 3A.2 `180s` backfill (`180_000` ms).
   - `PredictionDetails.jsx` & `PatientMonitoringWorkspace.jsx`: integrate `formatConfidenceScore()`, `UNCALIBRATED_SCORE_NOTE`, `formatQualityReasons()`, `StatusBadge` SQE statuses (`TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`), `qualityEngineVersion`, and fix `<Check />` vs `<AlertTriangle />`/`<Clock3 />` in prediction history items.
   - `SimulatorControls.jsx`: preserve `simulation.lastStep` and `simulation.workerGeneration` visibility cleanly.
4. **Integrate & Fix Light/Dark Theme CSS:** If integrating theme switching (`main.jsx`, `AppLayout.jsx`, `index.css`, `App.css`):
   - Fix `.summary-icon-amber` background/foreground contrast (`App.css:553-556`).
   - Remap `--success` (green) and `--warning` (amber) in `:root` and `.dark` (`index.css`) to distinguishable semantic hues rather than blue chart tokens.
   - Theme the remaining 42 dark hex rules in `App.css:2502-2672` (`.button-danger`, `.breakdown-*`, `.active-sessions-empty`, `.active-session-card`, etc.) using CSS custom properties so `DashboardPage` passes both light and dark WCAG readability.
5. **Preserve Local ESLint Fix & Merge Tests:** Keep `button.jsx` (`export { Button }`); merge remote `PatientDetailsPage.test.jsx` with local `predictionDisplay` + SQE assertions so `vitest`, `eslint .` (`0` errors), and `vite build` all pass.
6. **Update Unified Setup Documentation:** Update `docs/SYSTEM_STATUS_AND_SETUP.md` (if included) to reflect `V1`–`V8`, SQE `phase3b_sqe:1.0.1`, Phase 3A.2 backfill, and current Phase 4.2 verified test counts without mixing historical snapshots.
7. **Post-Integration Live Verification (Phase 4.2B Exit Gate):** Run isolated temporary PostgreSQL 19 + backend (`mvnw test`) + AI sidecar (`pytest`) + simulator worker (`pytest`) + `frontend` (`npm test`, `npm run lint`, `npm run build`) + **live Chromium Playwright E2E** across Login -> Dashboard (light & dark) -> Patient Monitoring Workspace (Overview, Trends & Signals, AI Analysis with SQE statuses + `UNCALIBRATED_SCORE_NOTE`, Session & Device, Simulator controls).
