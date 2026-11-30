# SOMNISENSE — Phase 4 Recommendations & Prioritised Action Plan

| Plan Field | Value |
|---|---|
| **Audit Date** | 2026-11-29 |
| **Overall Phase 4 Audit Verdict** | **`PASS WITH LIMITATIONS`** |
| **Primary Recommendation** | Complete quick `P1` software/hygiene fixes + isolate Postgres backend regression test verification **before final MCA academic submission**; defer external confirmatory validation (`MESA`), `SQE` threshold re-tuning, and BLE hardware integration strictly to post-submission **`P3` research phases**. |

---

## 1. Consolidated State Assessment (`Fixed`, `Mitigated`, `Unresolved`, `Unverified`)

### 1.1 What Is Genuinely Complete
- End-to-end 4-service architecture (`React` -> `Spring Boot + PostgreSQL (Flyway V1–V8)` -> `FastAPI Model C + SQE` & `HTTP Simulator Worker`).
- Cryptographic preservation (`5/5` SHA-256 checksums intact) of frozen Phase 7 Model C (`v1.0.0`).
- Offline PhysioNet UCDDB exploratory pipeline (`scripts/qa/phase3d/`) and offline NSRR MESA confirmatory pipeline + governance packet (`scripts/qa/phase3d/mesa/`, `6/6` tests passing, `--dry-run` ready).
- Deterministic physical-sensor HTTP replay harness & unit suite (`scripts/qa/phase3e/`, `3/3` tests passing).

### 1.2 Verified `FIXED` Items
- **Channel-Wise 1 Hz Aggregation (`C1/C2`):** `build_1hz_causal_grid_with_metadata` preserves sibling channel samples independently of partial `NULL` readings.
- **Ingestion vs Model Domain Alignment (`B9`):** Storage bounds `[40, 100]` / `[20, 250]` reconcile cleanly against Model C bounds `[50, 100]` / `[30, 220]` with explicit `OUT_OF_MODEL_RANGE` segregation.
- **Boundary-Safe Score Serialization (`B10`):** `serialize_boundary_safe_score`, `BigDecimal(7,6)`, and `formatConfidenceScore` prevent `0.499999` (`NORMAL`) from ever displaying as `50.0%` (`APNEA_EVENT`).
- **Fragmented Coverage-Ready Backfill (`Phase 3A.2`):** Atomic post-commit `REQUIRES_NEW` backfill inspection enforces `>= 48/60` (`80%`), gap `<= 5s`, `180s` age limit, `max 1` re-evaluation, and atomic SQL CAS (`PredictionRepository.applyBoundedBackfillUpdate`).

### 1.3 Verified `MITIGATED` Items
- **Signal Integrity Heuristic Gating (`Phase 3B`):** Synthetic anomalies `B2–B8` and genuine probe dropouts are blocked reliably; however, `180s` context freeze is dead config and smooth resaturation collapses severe-apnea acceptance (`AUD-001`, `AUD-002`).
- **Pre-Hardware Endurance & Protocol Replay (`Phase 3E`):** Bounded `180s` soak (`1,800` frames, `0` deadlocks) passed historically, yet full `120`-minute (`7200s`) soak & direct Java/Python PID RSS tracking remain missing (`AUD-007`).
- **UI Clinical Disclaimers:** Uncalibrated score and non-diagnostic disclaimers exist consistently in `predictionDisplay.js` and `PatientDetailsPage.jsx`, while four unrouted `0`-byte page files sit in `frontend/src/pages/` and `useMockApi` defaults `true` (`AUD-004`).

### 1.4 `UNRESOLVED` & `UNVERIFIED` Items
- **Unresolved Software/Technical Defects:** `AUD-001` (resaturation SQE collision via unbranched `sign_reversal_rate`), `AUD-002` (unused `joint_extended_freeze_seconds = 180` & unused `half_shift_threshold`), `AUD-004` (four `0`-byte stub pages + mock default), `AUD-005` (`300s` causal baseline context blind spot in `findOverlappingForBackfillInspection`), `AUD-006` (`spo2_time_below_*` unscaled coverage counts & `hr_slope` `ddof` quirk inherited from training).
- **Unverified Infrastructure / Scientific Boundaries (`AUD-013`, `AUD-003`):**
  - `204` Postgres Spring Boot integration tests **`NOT EXECUTED`** in Phase 4 due to protected host Postgres boundary (`221/221` last reported in Phase 3A.2/3E).
  - Real `1 Hz` Nonin confirmatory accuracy & clinical calibration (`MESA_ACCESS_NOT_GRANTED`).
  - Physical BLE finger oximeter timing, jitter, and hardware motion rejection.

---

## 2. Priority Action Plan (`P0`–`P3`)

### `P0 — CRITICAL` (Blockers That Would Invalidate Results or Expose Secrets)
- **None observed in software infrastructure** (`5/5` Model C hashes intact, zero committed raw datasets or secrets, zero `predict_proba` leak on `DEGRADED`/`REJECTED`, no diagnostic misinformation on active routes).
- **Strict Submission Rule (`P0` Governance):** Never present UCDDB exploratory metrics or MESA `--dry-run` fixture counts as clinical validation accuracy or real MESA results in the MCA thesis.

### `P1 — REQUIRED BEFORE FINAL MCA ACADEMIC SUBMISSION`
1. **Clean Frontend Dead Files & Default Mock Safety (`AUD-004`, React Owner):**
   - Remove the four unrouted `0`-byte stubs (`AlertsPage.jsx`, `AnalyticsPage.jsx`, `LiveMonitoringPage.jsx`, `SessionsPage.jsx`) or replace with deliberate routed views, and change `frontend/src/services/api/apiConfig.js` or Vite production env docs so `--mode production` fails loudly rather than silently falling back to mock data if `VITE_USE_MOCK_API` is missing.
2. **Reconcile Dead `joint_extended_freeze_seconds = 180` & Unused Arg in `sensor_quality.py` (`AUD-002`, Python AI Owner):**
   - Explicitly wire `ctx_spo2_stats`/`ctx_hr_stats` against `joint_extended_freeze_seconds = 180` (updating `test_b1_through_b8_historical_fixtures` so `<180s` passes `B1` while `>=180s` extended joint freeze triggers rejection) — OR remove unused config field clearly if intentionally disabled. Remove dead `half_shift_threshold` parameter drift confusion. *(Note: requires user authorization before touching `sensor_quality.py`, since Phase 3B is currently frozen.)*
3. **Run Isolated Temp-Postgres Full Backend Integration Suite (`AUD-013`, Backend/QA Owner):**
   - Execute full `mvnw.cmd test` (`221` tests including `204` `@SpringBootTest` Postgres tests) against a fresh `%TEMP%` PostgreSQL 19 instance (matching Phase 3A.2 tooling) after any `P1` edit so zero regressions are extrapolated.
4. **Fix Soak Telemetry PID Filtering & Run `>= 30–120` Min Soak Check (`AUD-007`, QA Owner):**
   - Update `run_phase3e_live.ps1` to measure real `java.exe` / `python.exe` worker RSS/CPU rather than wrapper `cmd.exe` PIDs and execute extended endurance testing.
5. **Git Working-Tree Hygiene (`AUD-010`, Repo Maintainer):**
   - Stage and commit clean cohesive feature commits on `stage4/continuous-monitoring-simulator` once authorized, verifying `datasets/` and `.env` remain excluded.

### `P2 — USEFUL SOFTWARE IMPROVEMENTS (POST-CORE / OPTIONAL PRE-SUBMISSION)`
1. **Namespace Isolation (`ai-service` vs `simulator-worker`, `AUD-010`):** Rename `app` packages (e.g., `somnisense_ai` / `somnisense_sim`) or isolate pytest `pythonpath` configs so all Python suites run cleanly in one `pytest` session without `ModuleNotFoundError`.
2. **Backfill Context Awareness & `Prediction.java` Javadoc (`AUD-005`, `AUD-012`):** Clarify `@Immutable` Javadoc in `Prediction.java` for bounded `REJECTED` single-revision updates and document/evaluate whether `300s` rolling-baseline backfill gaps should trigger downstream window re-checks.
3. **Soften `APNEA_EVENT` Badge Label (`Frontend`):** Change `StatusBadge.jsx:29` from `'Apnea event'` to `'Possible apnea event'` for consistency with the non-diagnostic review banner.

### `P3 — POST-PROJECT RESEARCH & CLINICAL VALIDATION`
1. **Complete NSRR DUA & Run Real MESA Confirmatory Evaluation (`N <= 2,056`, `AUD-003`):** Use the ready pipeline in `scripts/qa/phase3d/mesa/mesa_validation_runner.py` to quantify real `1 Hz` Nonin feature shift, calibration (`ECE`, slope/intercept), demographic subgroup fairness, and `OxStatus` vs Phase 3B concordance.
2. **Calibrate Phase 3B Resaturation Separation (`AUD-001`):** Only *after* inspecting MESA waveform distributions, update `_detect_channel_noise` / `_detect_channel_drift` to require elevated `sign_reversal_rate` / oscillatory entropy before flagging steep SpO2 rises (`>=1.8%/s`), recovering blocked severe-apnea windows cleanly.
3. **Develop Model C v2.0:** Fix `spo2_time_below_*` scaling and `hr_slope` `ddof`, test probability calibration (Platt/temperature scaling adjusted to community prevalence), add sleep/wake gating (`AUD-008`), and evaluate physical BLE hardware (`AUD-009` per-device gateway TLS/auth & rate limiting).

---

## 3. Proposed Sequence, Ownership & Acceptance Criteria

| Step | Owner | Change Scope | Mandatory Regression Gate |
|---|---|---|---|
| **1 (Pre-Sub Software Polish)** | Frontend + Git Maintainer | Delete `4` empty UI stubs (`Alerts/Analytics/LiveMonitoring/Sessions`), harden `useMockApi` build config | `npm test` (`>=12/12`), `npm run lint` (`0` errors), `vite build` (`MOCK` + `LIVE` bundle scan) |
| **2 (Optional Authorized SQE Guard Cleanup)** | Python AI Engineer | Enforce `joint_extended_freeze_seconds` (`>=180s`) cleanly & update `test_b1` fixture *(ONLY if user unfreezes `sensor_quality.py`)* | `pytest ai-service/tests` (`>=20/20` passing), `5/5` Model C hashes unchanged |
| **3 (Endurance & Backend Gate)** | Backend / QA Engineer | Fix `run_phase3e_live.ps1` Java/Python PID RSS telemetry; execute full Postgres `mvnw.cmd test` + extended soak | `221/221` JUnit passing on isolated PG 19 + `0` deadlocks/rollbacks |
| **4 (Academic Submission)** | Team Lead / Academic Author | Commit clean repo snapshot (when authorized); include explicit Model C / SQE / MESA scope limitations in thesis | Phase 4 audit matrix 100% reconciled |
| **5 (Post-MCA `P3` Research)** | ML Research Lead | Submit NSRR MESA DUA (`SOMNISENSE_PHASE_3D_C_NSRR_APPLICATION_SUPPORT_MESA.md`), run confirmatory MESA evaluation & design `v2.0` + physical BLE trial | Pre-registered MESA `AUROC/ECE/CI95` + Phase 3B resaturation recall >= calm NREM specificity |

---

## 4. Final MCA Submission Readiness Matrix

| Submission Criterion | Current Readiness | Supporting Evidence & Caveats |
|---|---|---|
| **System Architecture & Code Isolation** | **READY** | Verified service decoupling, stateless AI sidecar, DB-less simulator worker (`databaseAccess=False`) |
| **Database & Backfill Engineering** | **READY** *(re-run full PG suite pre-freeze)* | `V1`–`V8` additive migrations cleanly checked; `17/17` pure JUnit passed in Phase 4 (`204` Postgres tests require temp DB run) |
| **Frontend Monitoring UI & Non-Diagnostic Guardrails** | **READY AFTER `P1` CLEANUP** | `12/12` Vitest + `eslint` + Vite build passed; remove `4` empty 0-byte page stubs & enforce explicit `VITE_USE_MOCK_API` |
| **Model C v1.0.0 Implementation & Hash Integrity** | **READY** | `5/5` hashes verified (`Model C` immutable); honest causal limitation & UCDDB calibration gaps documented |
| **Phase 3B SQE Signal Integrity** | **READY FOR PROTOTYPE DISCLOSURE** | `20/20` tests pass; document rapid-resaturation false rejection (`7.95%` UCDDB) and unused `180s` joint freeze as known research findings |
| **Clinical Accuracy / Confirmatory Generalization / Hardware Trial** | **OUT OF CURRENT MCA SCOPE (`P3`)** | Explicitly disclosed as **`NOT VERIFIED`** (`MESA_ACCESS_NOT_GRANTED`, no physical BLE oximeter attached) — scientifically sound and academically defensible |
