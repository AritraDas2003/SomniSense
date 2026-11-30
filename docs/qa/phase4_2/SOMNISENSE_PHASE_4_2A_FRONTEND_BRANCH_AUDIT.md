# SOMNISENSE — Phase 4.2A Independent GitHub Branch & Frontend Source Audit

**Audit Date:** 2026-11-29  
**Audit Phase:** Phase 4.2A (Read-Only Remote Inspection + Authorized Report Creation)  
**Target Remote Repository:** `https://github.com/AritraDas2003/SomniSense.git`  
**Target Branch / HEAD Audited:** `feature/live-monitoring-ui` at `015e9de7e165ca80b013a530e524f481f291ad58` (`feat(frontend): add live patient monitoring workspace`)  
**Remote Author / Commit Date:** Aritra Das `<aritra.zen19@gmail.com>`, `Sun Nov 29 18:21:21 2026 +0530`  
**Remote Base / Merge-Base:** `stage4/continuous-monitoring-simulator` at `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`  
**Local Primary Workspace Baseline:** `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` (`stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` + local uncommitted Phase 3A–4.1 work)  
**Inspection Sandbox:** Clean isolated clone in `%TEMP%\somnisense_phase42a_review_20261129` (no modifications applied to `SomniSense_Team` source or prototype)

---

## 1. Executive Summary

Teammate branch `feature/live-monitoring-ui` (`015e9de`) delivers a well-structured, multi-tab React 19 + Recharts live patient monitoring workspace under `frontend/src/features/monitoring/`, switches the frontend default from mock mode to live Spring Boot API mode (`VITE_USE_MOCK_API=false` by default in `frontend/src/services/api/apiConfig.js`), adds granular polling helpers in `frontend/src/services/patientService.js` and `frontend/src/services/deviceService.js`, introduces a light/dark theme toggle in `AppLayout.jsx` backed by CSS custom properties, and documents setup and end-to-end verification in `docs/SYSTEM_STATUS_AND_SETUP.md`.

Crucially, `feature/live-monitoring-ui` introduces **zero changes** to `backend/`, `ai-service/`, `simulator-worker/`, Flyway migrations (`V1`–`V6` on remote), frozen Model C v1.0.0 artifacts, or `package.json` / `package-lock.json`. Its API calls target existing Stage 4–9 Spring Boot endpoints without altering authentication (`HttpOnly` cookie session + `CookieCsrfTokenRepository` `X-XSRF-TOKEN`) or RBAC boundaries.

**Overall Audit Verdict:** **SAFE FOR SELECTIVE INTEGRATION (DO NOT BLIND-MERGE)** — The modular `features/monitoring/` UI and `useMockApi` live-by-default switch are high-value and architecturally compatible, **but blind merging or direct replacement of local `PatientDetailsPage.jsx`, `App.css`, `index.css`, and `docs/SYSTEM_STATUS_AND_SETUP.md` would regress critical Phase 3B/3C/4.1 safeguards** (specifically `sensorQuality` reason/status visibility, `UNCALIBRATED_SCORE_NOTE`, the `formatConfidenceScore()` sub-threshold rounding guard, `StatusBadge` SQE tokens, and Phase 3A.2/4.1 documentation accuracy) and introduce light-mode contrast/icon regressions already visible in `App.css`.

---

## 2. Git Lineage & Change Inventory

### 2.1 Branch Ancestry Verification

- `git ls-remote` confirmed:
  - `refs/heads/feature/live-monitoring-ui` = `015e9de7e165ca80b013a530e524f481f291ad58`
  - `refs/heads/stage4/continuous-monitoring-simulator` = `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`
- `git merge-base 015e9de7e165ca80b013a530e524f481f291ad58 63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` returned **`63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`**.
- Commit count ahead of published base: **1 squashed/single feature commit** (`015e9de`).
- Diff magnitude: **22 files changed, 4,747 insertions(+), 1,183 deletions(-)**.

### 2.2 Categorized File Inventory (`63c0b30..015e9de`)

| Category | Status | File Path | Delta | Notes |
| --- | --- | --- | --- | --- |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/PatientMonitoringWorkspace.jsx` | +651 | Main multi-tab live workspace (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`) |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/components/MonitoringCharts.jsx` | +252 | Recharts `SynchronizedTrends`, `ClassificationTimeline`, `DataAvailabilityTimeline`, `ClassDistribution` |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/components/MonitoringInfoSheet.jsx` | +179 | Slide-over drawer for Patient (Personal/Contact/Medical), Device, and Session records |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/components/PredictionDetails.jsx` | +119 | Selected prediction detail card + paginated window history list |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/components/SimulatorControls.jsx` | +55 | Scenario, seed, Start/Pause/Resume/Stop controls for active `SIMULATED` sessions |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/useLiveMonitoring.js` | +231 | Visibility-aware 2s incremental polling hook + initial 6h bounded history loader |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/monitoringData.js` | +209 | DTO mappers (`toPatientView`, `toDeviceView`, `toSessionView`, `toReading`, `toPrediction`), `mergeById`, downsampling `toChartSeries`, `toAvailabilitySegments` |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/monitoringConfig.js` | +40 | Window (`60s`/`10s`), `CLASS_CONFIG`, `SCENARIOS`, `TIME_RANGES`, polling/gap/stale constants |
| **Frontend — Feature Module** | Added | `frontend/src/features/monitoring/monitoring.css` | +1,967 | Dedicated CSS rules for monitoring workspace |
| **Frontend — Pages / Layout** | Modified | `frontend/src/pages/patients/PatientDetailsPage.jsx` | -747/+... (replaced with 8-line wrapper) | **Direct conflict with local Phase 3C/4.1 `PatientDetailsPage.jsx`** |
| **Frontend — Pages / Layout** | Modified | `frontend/src/components/layout/AppLayout.jsx` | +27/-... (net ~+23) | Light/dark theme switcher (`somnisense-theme` in `localStorage`) + sidebar copy (`Spring Boot API` vs `Mock API connected`) |
| **Frontend — Services / Config** | Modified | `frontend/src/services/api/apiConfig.js` | +2/-1 | Sets `useMockApi = configuredMockMode === 'true'` (live API by default) |
| **Frontend — Services / Config** | Added | `frontend/.env.example` | +8 | Documents `VITE_API_BASE_URL=http://localhost:8080/api/v1` and `VITE_USE_MOCK_API=false` |
| **Frontend — Services / Config** | Modified | `frontend/src/services/deviceService.js` | +5 | Adds `getDevice(deviceId)` -> `GET /devices/${encodeURIComponent(deviceId)}` |
| **Frontend — Services / Config** | Modified | `frontend/src/services/patientService.js` | +17 | Adds `getSessionReadings`, `getLatestReadings`, `getSessionPredictions`, `getSimulation` |
| **Frontend — Root & Styling** | Modified | `frontend/src/main.jsx` | +4 | Pre-render initialization of `.dark` class on `document.documentElement` from `localStorage`/`matchMedia` |
| **Frontend — Root & Styling** | Modified | `frontend/src/App.jsx` | +2 | Imports and renders `<Toaster position="top-right" richColors />` from `sonner` |
| **Frontend — Root & Styling** | Modified | `frontend/src/index.css` | +218/-... | Light `:root` + `.dark` OKLCH theme variables + semantic aliases |
| **Frontend — Root & Styling** | Modified | `frontend/src/App.css` | +572/-... | Converts lines 1–2495 from dark hex literals to CSS variables; lines 2502–2672 retain 42 dark hex colors |
| **Frontend — Tests** | Modified | `frontend/src/test/PatientDetailsPage.test.jsx` | +228/-... (5 tests) | Updated unit tests covering placeholder state, `NEEDS_REVIEW` + no review button, `REJECTED` reason, 2s polling, simulator + confirm cancel/end + stop polling |
| **Documentation** | Added | `docs/SYSTEM_STATUS_AND_SETUP.md` | +337 | Windows setup guide + honest milestone snapshot + 66-check live system run record (relative to `63c0b30`) |
| **Documentation** | Modified | `frontend/README.md` | +59/-... | Updated to document live-by-default mode and explicit mock opt-in |
| **Backend / AI / Simulator / DB / Deps** | **Unchanged** | `backend/`, `ai-service/`, `simulator-worker/`, `db/migration/`, `package.json`, `package-lock.json` | 0 | Zero diffs in remote branch |

---

## 3. Architecture & UI Capability Assessment

### 3.1 What Is Genuinely New & Valuable

1. **Production-Safe API Default (`apiConfig.js`):** Switching `useMockApi = configuredMockMode === 'true'` ensures production builds (`vite build`) and unconfigured local runs talk to the Spring Boot backend rather than silently falling back to `src/services/mocks/`. Mock demo credentials/data are excluded from the compiled production JS bundle (`0` matches for `SomniDemo123` in `dist/assets/*.js`).
2. **Incremental Polling & Bounded History (`useLiveMonitoring.js`):**
   - Initial session load pages up to `22 x 1000 = 22,000` readings (`~6.1 hours` at 1 Hz) and `22 x 100 = 2,200` predictions, discarding older reading pages when sessions exceed ~6h.
   - Subsequent active-session updates poll every `POLL_INTERVAL_MS = 2,000 ms` using a `setTimeout` recursion guarded by `busy` and `stopped` flags plus `document.visibilityState === 'visible'` checks and a `visibilitychange` listener, preventing overlapping requests and pausing background polling cleanly.
   - Every `5th` poll (`10s`) runs `refresh()` to re-sync patient, session, latest overview readings/predictions, and optional device metadata (`GET /devices/{id}`).
3. **Synchronized Multi-Chart & Coverage Visualization (`MonitoringCharts.jsx` & `monitoringData.js`):**
   - `toChartSeries()` downsamples >600 points into averaged time buckets while inserting explicit `{ spo2: null, heartRate: null }` break points whenever consecutive timestamps exceed `Math.max(5_000, bucket * 2)` ms, paired with Recharts `connectNulls={false}` so signal gaps remain visible instead of linearly interpolated.
   - `toAvailabilitySegments()` computes continuous `available`, `delayed` (`receivedAt - measuredAt > 5,000 ms`), and `missing` intervals.
   - Synchronized crosshair (`syncId="somnisense-trends"`), `ReferenceArea` highlight around any selected 60s prediction window, and `ClassificationTimeline` zoom-to-window (`[windowStart - 2m, windowEnd + 2m]`) work coherently.
4. **Session & Simulator Lifecycle UX:** Confirms both `End monitoring` and `Cancel session` via an accessible `alertdialog` modal (`Escape` + backdrop close), renders scenario/seed locking while `RUNNING`/`PAUSED`, and uses `sonner` toasts for operator feedback.
5. **Non-Diagnostic Guardrails:** Consistently presents `"Model output only. This is not a diagnosis."`, labels simulated streams (`SIMULATED SOURCE · LIVE FEED`), avoids inventing `0%`/`0 bpm` defaults (renders `—`), labels window distributions as `"not event counts"`, and suppresses review buttons until backend schema persistence exists.

### 3.2 Engineering Defects, Regressions & Limitations Identified

#### Critical / High-Priority Integration Regressions vs Local Phase 4.1 Baseline
1. **Complete Loss of Phase 3B/3C/4.1 Sensor Quality Engine (`sensorQuality`) Visibility:**
   - `monitoringData.js:111-127` (`toPrediction`) maps `prediction.inputQualityStatus` and `prediction.errorMessage` but discards `prediction.sensorQuality` (`overallStatus`: `TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`; `spo2Status`; `hrStatus`; `reasonCodes`; `qualityEngineVersion`; `summary`).
   - Replacing local `PatientDetailsPage.jsx` would erase `PredictionOutcomeBanner`, per-channel quality display, `formatQualityReasons()` translation, and SQE `v1.0.1` metadata from the UI.
2. **Loss of Phase 4.1 Uncalibrated Score Disclosure & Sub-Threshold Rounding Guard:**
   - `PredictionDetails.jsx` lines `49`, `61`, and `66` render `(prediction.score * 100).toFixed(0)` and `.toFixed(1)` labeled `"Model score"`.
   - Local Phase 4.1 `frontend/src/lib/predictionDisplay.js` intentionally introduces `"Model score (uncalibrated)"`, `UNCALIBRATED_SCORE_NOTE`, and `formatConfidenceScore()` so a sub-threshold `NORMAL` prediction (e.g., `0.49999`) cannot round up to `50.0%`. Remote code drops both.
3. **Loss of Simulator Fencing Metadata & `DashboardPage` Context Alignment:**
   - Local `PatientDetailsPage.jsx` displays `simulation.lastStep` and `simulation.workerGeneration` for active simulator diagnostics; remote `SimulatorControls.jsx` omits both.
   - Remote `App.jsx`/`AppLayout.jsx`/`PatientDetailsPage.jsx` omits local `StatusBadge.jsx` mappings for SQE statuses (`TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`) if SQE badges are rendered on patient details.

#### Functional & UX Bugs Within Remote Branch Code Itself
4. **Known CSS Defect Confirmed in Root Cause (`App.css:553-556` + `index.css:85-88`):**
   - `App.css:553-556` defines `.summary-icon-amber { color: var(--warning); background: var(--warning); }`. Furthermore, `index.css:85-88` maps BOTH `--success: var(--chart-2)` and `--warning: var(--chart-4)` to blue/indigo OKLCH tones (`266°–269°` hue) in light mode instead of distinct green and amber hues. This causes the **"Needs review" icon on `DashboardPage` to render as a solid blue square** (documented by the teammate in `docs/SYSTEM_STATUS_AND_SETUP.md:95`) and causes `SpO2` / `NORMAL` (`--success`) vs `ERROR` (`--warning`) colors in charts and timelines to appear blue/indigo instead of semantic green/amber.
5. **Unthemed Light-Mode Contrast Bug in `App.css:2502-2672`:**
   - The bottom ~350 lines of `App.css` still retain **42 hardcoded dark-mode hex colors** (`#171b16`, `#dbe2d4`, `#2f372d`, `#8b9485`, `#2b3129`, etc.). In light mode (now the default), `.active-sessions-empty strong` renders `#dbe2d4` text on white `var(--surface-raised)` background (near-invisible contrast), and `.active-session-card` renders dark `#171b16` cards inside a white page.
6. **Minor Prediction History Icon Mismatch (`PredictionDetails.jsx:101-103`):**
   - In the `PredictionDetails` card header (`ReviewBadge`), both `NEEDS_REVIEW` and `ERROR` render `<Clock3 />`, while `COMPLETED` and `REJECTED` render `<Check />`. In the history list (`lines 101-102`), only `item.status === 'NEEDS_REVIEW'` renders `<Clock3 />`, meaning both `ERROR` and `REJECTED` rows misleadingly display a checkmark `<Check />`.
7. **Pre-existing ESLint Error Unresolved (`components/ui/button.jsx:56`):**
   - Remote branch still exports `buttonVariants` alongside `Button`, triggering `react-refresh/only-export-components`. Our local Phase 4.1 workspace already fixed this (`export { Button }`).
8. **30s Poll Overlap vs Phase 3A.2 180s Bounded Backfill Window (`useLiveMonitoring.js:18, 169-175`):**
   - Incremental reading polls request `from = lastMeasuredRef.current - 30_000`. Delayed physical telemetry arriving `>30s` behind `lastMeasured` (supported up to `180s` by Phase 3A.2) will not be picked up by the 2s poll, though every 10s `refresh()` pulls the newest 300 readings (`size: 300`). Similarly, prediction polling fetches only `page: 0, size: 20` (`200s` at 10s stride); predictions backfilled slightly older than 20 windows will wait until a full page reload.
9. **Redundant Initial HTTP Requests (`useLiveMonitoring.js:80-89`):**
   - On first mount (`sessionId !== sessionIdRef.current`), `refresh()` calls `getPatientOverview()` (which already fetches `readings` page 0 + lastPage + `predictions` page 0 + `latestReadings` + `simulation`) and immediately re-fetches full `loadReadingHistory()` and `loadPredictionHistory()` from `page=0` in parallel, duplicating page-0 traffic on mount.

---

## 4. Security, Authentication, CSRF & Data-Integrity Review

| Security Domain | Finding | Evidence | Status |
| --- | --- | --- | --- |
| **Session Authentication** | Preserved (`withCredentials: true`, cookie-based, `/auth/login`, `/auth/me`, `/auth/logout`) | `httpClient.js:46`, `authService.js:27-74` | **PASS** |
| **CSRF Protection** | Preserved (`withXSRFToken: true`, `XSRF-TOKEN` / `X-XSRF-TOKEN`, 403 `CSRF_TOKEN_INVALID` retry once via `/auth/csrf`) | `httpClient.js:47-49, 61-70` | **PASS** |
| **Session Expiry Handling** | Preserved (`somnisense:session-expired` disables live polling & action controls immediately) | `useLiveMonitoring.js:142-152`, `PatientMonitoringWorkspace.jsx:361` | **PASS** |
| **Role-Based Access Control (RBAC)** | All new endpoints (`GET /devices/{id}`, `GET /sessions/{id}/readings`, `GET /sessions/{id}/predictions`, `GET /sessions/{id}/simulation`) permit `ADMIN` and `OPERATOR`; none hit `ADMIN`-only `/users/**` | Verified against `DeviceController.java:40`, `ReadingController.java:22`, `PredictionController.java:25`, `SimulationController.java:25` | **PASS** |
| **Secret Exposure** | Zero matches for `8090`, `8095`, `INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER`, `postgres`, `5432` across source and `dist/` bundle | `Select-String` scan across remote `frontend/` & compiled `dist/` | **PASS** |
| **Production Mock Leakage** | `VITE_USE_MOCK_API` defaults to `false`; mock demo password `SomniDemo123!` is eliminated from built JS (`0` hits in `dist/assets/`) | `apiConfig.js:4`, `dist/` string scan | **PASS** |
| **URL Encoding & XSS Safety** | `patientId`, `sessionId`, `deviceId` consistently wrapped in `encodeURIComponent(...)`; React JSX escaping used throughout (`dangerouslySetInnerHTML` absent) | `patientService.js`, `deviceService.js` | **PASS** |

---

## 5. Verification Evidence Executed in Isolated `%TEMP%` Clone

All remote checks below were executed strictly inside `%TEMP%\somnisense_phase42a_review_20261129\frontend` after `npm ci` (`478 packages`), leaving `SomniSense_Team` untouched:

| Check | Command | Exit Code | Exact Result | Scope / Caveats |
| --- | --- | --- | --- | --- |
| **Frontend Unit Tests** | `npm test` (`vitest run`) | `0` | **4 test files, 12/12 tests passed** (`2.19s`): `StatusBadge.test.jsx` (2), `services.test.js` (3), `DashboardPage.test.jsx` (2), `PatientDetailsPage.test.jsx` (5) | Run in `jsdom` with `vi.mock` for services & `recharts`; does not prove live backend wiring |
| **ESLint** | `npm run lint` (`eslint .`) | `1` | **1 error, 0 warnings** (`src/components/ui/button.jsx:56:18` `react-refresh/only-export-components`) | All 9 new `features/monitoring/` files + modified pages/services passed with 0 errors/warnings |
| **Production Vite Build** | `npm run build` (`vite build`) | `0` | **Succeeded in `747ms`** (`2,663` modules): `dist/index.html` (`0.48 kB`), `PatientDetailsPage-*.css` (`29.64 kB`), `index-*.css` (`67.94 kB`), `PatientDetailsPage-*.js` (`483.77 kB`), `index-*.js` (`483.94 kB`) | Clean ESM bundle; `SomniDemo123` tree-shaken (`0` hits) |
| **Backend / AI / Simulator Suites on Remote** | Static `git diff` verification | N/A | **No diff (`0` files modified)** vs `63c0b30`; not re-executed in `%TEMP%` | Teammate reported (`SYSTEM_STATUS_AND_SETUP.md`): `201/201` backend, `7/7` AI, `10/10` sim, `66/66` live script against `63c0b30` — distinct from local Phase 4.1 suite (`222/222` backend, `22/22` AI, `12/12` frontend, `0` lint) |
| **Live Browser E2E on Remote Branch** | **NOT EXECUTED** in Phase 4.2A | — | Protected host PG/8080 respected; live multi-service run deferred to Phase 4.2B post-integration verification | Teammate self-reported Chromium live smoke in `docs/SYSTEM_STATUS_AND_SETUP.md:309-336` |

---

## 6. Audit Summary & Recommendation

1. **`feature/live-monitoring-ui` (`015e9de`) is a pure frontend + documentation branch** with strong architectural separation (`src/features/monitoring/`), clean live polling, synchronized Recharts telemetry with explicit gap/availability representation, and real-API-by-default production behavior.
2. **No backend, AI, SQE, Model C, simulator, or database regressions exist in the remote diff itself**, because none of those subsystems were touched.
3. **Direct blind merge into `SomniSense_Team` MUST NOT be performed** because it would overwrite local Phase 3C/4.1 `PatientDetailsPage.jsx` (dropping `sensorQuality`, `UNCALIBRATED_SCORE_NOTE`, `formatConfidenceScore()`, and simulator fencing diagnostics), overwrite Phase 4.1 documentation context in `docs/SYSTEM_STATUS_AND_SETUP.md`, and introduce light-mode CSS regressions (`App.css:553-556`, `App.css:2502-2672`, `index.css:85-88`).
4. **Recommended Path (Phase 4.2B):** Selectively port `src/features/monitoring/`, service additions, `apiConfig.js` live-by-default change, `.env.example`, and `AppLayout.jsx` theme toggle while preserving all Phase 3B/3C/4.1 SQE displays, `predictionDisplay.js` helpers, `button.jsx` lint fix, semantic OKLCH colors, and `App.css` light/dark contrast fixes — followed by full Spring Boot + PG + Chromium E2E verification.
