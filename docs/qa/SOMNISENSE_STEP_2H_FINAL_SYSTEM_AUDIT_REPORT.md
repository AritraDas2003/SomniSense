# SOMNISENSE — STEP 2H: FINAL SYSTEM AUDIT & PRE-HARDWARE READINESS ASSESSMENT

| Field | Value |
|---|---|
| **Document ID** | STEP-2H-FINAL-AUDIT-001 |
| **Audit Date** | 2026-11-27 |
| **Team Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Protected Prototype (Read-Only)** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense` |
| **Verified Branch & Commit (`HEAD`)** | `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Authoring Roles** | Principal Software Architect, Senior ML Engineer, QA Lead, Technical Auditor |
| **Companion Deliverables** | [Master Validation Scorecard](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_MASTER_VALIDATION_SCORECARD.md) · [Pre-Hardware Readiness Matrix](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PRE_HARDWARE_READINESS_MATRIX.md) |
| **FINAL READINESS VERDICT** | **NOT READY FOR HARDWARE INTEGRATION** |

> **Audit Warning:** No application source code, Model C artifacts, Flyway migrations, security rules, dependencies, or Git history were modified in Step 2H. Frozen `phase7_model_c:1.0.0` remains untouched at commit `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`, strictly intended as a **non-diagnostic research/educational component**. **Zero clinical or patient-facing deployment is authorized.**

---

## 1. Executive Summary

Across Steps 1 and 2A–2G (plus the Step 2G post-campaign forensic reconciliation), the SOMNISENSE software platform underwent an exhaustive multi-tier verification campaign spanning static architecture inspection, `228` automated unit/integration tests (`17` Python, `201` Java/PostgreSQL, `10` React Vitest), `26` live HTTP health/CSRF/CORS/internal-auth probes, Chromium Playwright E2E workflows, dedicated Model C structural/performance benchmarking, a `907.66 s` (`15`-minute) `10`-session soak test with live UI and `4` injected faults, and a `20`-session targeted forensic retest.

**What works well:** The distributed Stage 4 architecture is structurally cohesive, fault-tolerant, deterministic, and responsive under synthetic load. Backend scheduler fairness, worker-generation fencing (`409 STALE_WORKER_GENERATION`), bounded exponential-backoff retry exhaustion (`10s -> 30s -> 90s`), `66/66` (`100%`) quiescent API-to-database parity, zero-DB simulator isolation, CSRF/RBAC security boundaries, and `phase7_model_c:1.0.0` byte-level reproducibility all passed verification cleanly.

**Why hardware integration is NOT READY:** Forensic verification ([Step 2G Reconciliation Addendum](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_EVIDENCE_RECONCILIATION_ADDENDUM.md)) exposed critical sensor-data and ML-boundary defects that were initially masked by harness timing bugs in Step 2G:
1. **Signal Quality (`FAILED`):** Stuck flatlines (`97/64`, `88/72` hypoxemia, `50/30` extreme) pass as `VALID` and output `COMPLETED / NORMAL`; heavy continuous 1/f noise passes as `VALID` and triggers false-positive `APNEA_EVENT` (`0.999228`).
2. **Sensor Aggregation (`FAILED`):** Partial-null readings in a 1-second bucket destroy valid values on the non-updated channel (`(NULL, HR)` overwrites valid `SpO2` to `NaN -> REJECT_EMPTY`).
3. **Input Contract Mismatch:** Spring Boot ingests `SpO2 [40,100]` / `HR [20,250]` while Python AI silently drops `[40,50)` / `[20,30)` / `(220,250]` to `NaN` (`REJECT_EMPTY`), leaving `signalQuality` unpopulated (`null`).
4. **Delayed Data Lockout:** Fixed `graceLag=3s` freezes empty windows as immutable `REJECT_EMPTY` before buffered BLE bursts `>3s` arrive.
5. **Serialization Paradox & Unvalidated Generalization:** Pre-rounding `>= 0.50` comparisons serialize `confidenceScore=0.5` alongside `NORMAL`, probability calibration is unestablished (`ECE=8.03%`), and **zero independent external labelled PSG validation data** has evaluated frozen Model C.

Consequently, SOMNISENSE is classified **NOT READY FOR HARDWARE INTEGRATION** (both for physical hardware bench roll-out without a pre-hardware hardening sprint and, even more strictly, unfit for patient-facing or clinical use). Completing **Phases 3A–3C & 3E** unlocks **controlled non-clinical hardware bench testing**; **Phase 3D** and paired human clinical validation remain mandatory before any patient/clinical claim.

---

## 2. Scope, Methodology & Authoritative Evidence Hierarchy

Reviewed all QA reports and raw machine-readable artifacts in `docs/qa/`:
- [SOMNISENSE_SYSTEM_PRETEST_AUDIT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_SYSTEM_PRETEST_AUDIT.md) (Step 1)
- [SOMNISENSE_STEP_2A_PYTHON_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2A_PYTHON_VALIDATION_REPORT.md) (Step 2A)
- [SOMNISENSE_STEP_2B_BACKEND_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2B_BACKEND_VALIDATION_REPORT.md) (Step 2B)
- [SOMNISENSE_STEP_2C_FRONTEND_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2C_FRONTEND_VALIDATION_REPORT.md) (Step 2C)
- [SOMNISENSE_STEP_2D_LIVE_SERVICE_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2D_LIVE_SERVICE_VALIDATION_REPORT.md) (Step 2D)
- [SOMNISENSE_STEP_2E_FULL_STACK_E2E_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2E_FULL_STACK_E2E_VALIDATION_REPORT.md) + 9 PNG screenshots (`evidence/step2e/`)
- [SOMNISENSE_STEP_2F_MODEL_C_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2F_MODEL_C_VALIDATION_REPORT.md) + 4 CSV/JSON artifacts (`evidence/step2f/`)
- [SOMNISENSE_STEP_2G_STRESS_PERFORMANCE_VALIDATION_REPORT.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_STRESS_PERFORMANCE_VALIDATION_REPORT.md) + [step2g_raw_results.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/step2g_raw_results.json)
- **Authoritative Correction Layer:** [SOMNISENSE_STEP_2G_EVIDENCE_RECONCILIATION_ADDENDUM.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_EVIDENCE_RECONCILIATION_ADDENDUM.md) + [retest_forensic_results.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/retest_forensic_results.json) + [phase_a_raw_audit_matrix.json](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/phase_a_raw_audit_matrix.json)
- [SOMNISENSE_PRE_HARDWARE_MODEL_C_IMPROVEMENT_ROADMAP.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PRE_HARDWARE_MODEL_C_IMPROVEMENT_ROADMAP.md)

Where initial Step 2G prose contradicted raw telemetry or retest behavior (Stage A P95 `37.35 ms` vs `4.51 ms`, `W-2G-03` scenario misattribution, `62/62` `size=200` HTTP `400`, pre-ingestion `REJECT_EMPTY`), this audit uses the **verified reconciliation addendum and retest evidence**.

---

## 3. Repository Baseline & Integrity Verification

Executed read-only checks directly prior to authoring Step 2H deliverables:

| Check | Verified Observation | Result |
|---|---|---|
| Active Workspace | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` | **PASS** |
| Branch & `HEAD` | `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` (`docs(stage4): add Milestone 4D QA runners...`) | **PASS** |
| Tracked Code Diff (`git diff --stat`) | Empty (`0` tracked source, config, migration, security, or build changes since published Stage 4 commit) | **PASS** |
| Untracked Files (`git status --short`) | Strictly `?? docs/qa/` (existing QA reports, PNG/JSON/CSV evidence + Step 2H deliverables) | **PASS** |
| Flyway Migrations (`V1`–`V6`) | All `6` migration scripts unchanged (`V1__baseline.sql` .. `V6__inference_jobs_and_simulation_leases.sql`) | **PASS** |
| Read-Only Prototype (`..\SomniSense`) | Newest file in `application/` remains `2026-11-24 19:49:26` (`test_simulator_s3.py`); untouched throughout campaign | **PASS** |
| Frozen Model C Hashes (Live SHA-256) | `feature_schema.json`: `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7`<br>`inference.py`: `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb`<br>`model_c_pipeline.joblib`: `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca`<br>`model_manifest.json`: `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418`<br>`model_metadata.json`: `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714` | **5/5 EXACT MATCH** |
| Protected Host Services | `PEMHTTPD-x64 = Running` (`8080`), `postgresql-x64-19 = Stopped` (`5432`) | **PASS** |

---

## 4. Consolidated Technical Verification (Steps 2A–2G)

### 4.1 Python AI Service & Simulator Worker
- **AI Service (`7/7` pytest, Step 2A/2F):** Model C hash lock (`EXPECTED_MODEL_SHA256`, `EXPECTED_SCHEMA_SHA256`), 16-predictor order contract (`APPROVED_16_PREDICTORS`), `0.0` helper-vs-pipeline probability residual, `1 Hz` causal bucketing (`360s` context, `60s` window, `300s` rolling baseline), strict `VALID`-only gating (`0` leaked calls across `14` quality-gate boundaries), `401` internal key auth, and `400 INVALID_REQUEST` bounds enforcement.
- **Simulator Worker (`10/10` pytest, Step 2A):** Seeded physiological scenarios (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`), `6` quality presets (`CLEAN`, `DEFAULT`, `NOISY`, `TRANSIENT_DROPOUT`, `DEGRADED`, `PROLONGED_DISCONNECT`), contiguous `readingKey` sequence across pause/resume (`fast_forward_before_step`), `409 STALE_WORKER_GENERATION` immediate termination (`FENCED_STOPPED`), lease expiry halt, and verified zero PostgreSQL drivers ([requirements.txt](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/simulator-worker/requirements.txt)) or DB sockets.
- **AI Performance (Step 2F/2G):** Direct model math `0.5573 ms` mean (`1,794.5/s`); full 360s `ModelCEngine` `12.87 ms` mean (`77.7/s`); live HTTP scaling across `1, 2, 4, 6` workers reached **`106.78 RPS`** (`46.70 ms` mean, `0` errors, 100% parity).

### 4.2 Spring Boot Backend & PostgreSQL
- **Automated Tests (Step 2B):** `201/201` JUnit tests passed across all `30` reconciled Surefire XML suites on an ephemeral PG 19.0 `%TEMP%` cluster (`somnisense_test_db`) with `ddl-auto=validate`, `0` skipped.
- **Flyway & Schema:** Migrations `V1`–`V6` applied cleanly across Steps 2B, 2D, 2E, 2G, and the 2G Retest (partial unique constraints on active assignments, active sessions, `(device_id, reading_key)`, `(session_id, model_version, window_start, window_end)`, plus `inference_window_jobs` and `simulation_runs` leases). Note non-blocking Flyway advisory that PG 19.0 is newer than verified v18.
- **Query Budget & Concurrency:** `DashboardService` executed `9` SQL prepared statements across `55` active sessions (Step 2B).
- **Retry & Persistence Design Clarified (Step 2G Issue D):** `inference_window_jobs` stores only failure/retry state transitions (`maxAttempts=4`, `10s/30s/90s` backoff), while attempt-1 successes persist directly to `predictions` (`D_JOB_TRACE`: `2 preds/0 jobs -> 1 RETRY_WAIT -> 1 SUCCEEDED/4 preds`).

### 4.3 React Frontend
- **Unit & Static Checks (Step 2C):** `10/10` Vitest tests (`4` suites: `services`, `StatusBadge`, `DashboardPage`, `PatientDetailsPage`); `0` errors/warnings across targeted linting of the `11` Stage 4D files; both `MOCK` (`455.45 kB` main chunk) and `LIVE` (`448.13 kB` main chunk, `-7.32 kB`) Vite builds exited `0`; LIVE bundle scan found `0` internal keys (`X-Internal-*`, `X-Ingestion-Key`), ports (`8090`, `8095`), or JDBC strings.
- **Pre-Existing Repo Lint Defect Preserved Accurately:** Repository-wide `npm run lint` still exits `1` solely due to untouched [button.jsx:56](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/frontend/src/components/ui/button.jsx#L45-L56) (`react-refresh/only-export-components`). Repo-wide lint is explicitly recorded with this warning, not claimed globally clean.
- **Browser E2E & Responsiveness (Steps 2E & 2G):** Playwright Chromium verified login/redirect, empty/active dashboard KPIs (`[10,7,3,2]`), Recharts vitals & history rendering, `"Model output only. This is not a diagnosis."` notice, session start/pause/resume/stop/cancel confirmation, `10s` polling stale-banner auto-recovery, expiry redirect, `0` unintended `pageerror`/`console.error`, and desktop (`1440x900`) / tablet (`820x1180`) / mobile (`390x844`) layout fit (`scrollWidth == innerWidth`) even during the 15-minute `10`-session soak. *(Gap noted: `B10` `50.0% / NORMAL` UI text & interactive `OPERATOR` login were verified via DB/HTTP rather than Chromium DOM walkthrough.)*

### 4.4 Live Integration, Stress, Soak & Fault Recovery (Corrected Step 2G Metrics)
- **End-to-End Integration (Step 2E):** Complete synthetic flow verified across `10` patients (`789` readings, `37/37` API-DB parity). Synthetic simulator results verify pipeline integration only—**not** clinical detection efficacy.
- **Concurrency & 15-Min Soak (Corrected Step 2G):**
  - Stages `A–D` (`1->3->7->10` sessions): `0` deadlocks, `0` rollbacks, `0%` API errors, `0` duplicate windows, Dashboard P95 latencies **`37.35 ms` (`A`), `32.49 ms` (`B`), `40.75 ms` (`C`), `38.47 ms` (`D`)**. Pre-stop telemetry snapshot timing accounted for Stage B/C/D `+2/+4/+2` DB reading deltas (strictly session-scoped, `0` duplicates).
  - `907.66 s` Soak (`10` sessions): `9,090` readings (`10.01/s`), `850` predictions (`0.9365/s`), `0/164` API errors, CPU avg `12.29%` / peak `29.48%`, Free RAM min `5,018.80 MB`, Java Private `772.54 -> 787.86 MB` (no leak).
  - Global DB: `50,667` commits, `0` deadlocks, `99.9978%` buffer hit ratio, and `1` non-lossy rollback (`0.002%`) in Phases 5–11.
- **Fault Injection (`8A`–`8D`):** Short AI outage auto-recovered (`RETRY_WAIT -> SUCCEEDED`); sustained outage cleanly exhausted after 4 attempts (`10s -> 30s -> 90s -> FAILED_EXHAUSTED` + `ERROR`); simulator restart incremented generation `1 -> 2` and rejected stale gen-1 payload with `409 STALE_WORKER_GENERATION` (`0` stale rows); backend restart recovered running simulation to `PAUSED` cleanly resuming to `RUNNING`.
- **Reconciled API-DB Parity:** Quiescent retest (`size=50` & `size=2`) achieved **`66/66` (`100%`)** exact record/order match across `20` sessions.

---

## 5. Architecture & Security Assessment

All ten Step 2H architectural & security invariants were verified intact by source inspection, bundle scans, live probes (`Step 2D`), and OS socket/process telemetry (`Step 2G Issue E`):
1. **Sole Gateway & DB Owner:** Spring Boot exclusively exposes public `/api/v1/**` and owns all PG JDBC pools (`simulator-worker` `pid` & `requirements.txt` verified DB-free; `databaseAccess=false`).
2. **Credential Isolation:** Internal `X-Internal-AI-Key`, `X-Internal-Sim-Key`, and `X-Ingestion-Key` never enter browser code or LIVE `dist`; `/api/v1/ingestion/**` uses an isolated stateless security chain (`@Order(1)`, CSRF/CORS disabled, `hasRole("INGESTION")`) in [IngestionSecurityConfig.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/security/ingestion/IngestionSecurityConfig.java).
3. **Staff Auth, CSRF & RBAC:** Stateful `JSESSIONID` (`HttpOnly`, `SameSite=Lax`, session fixation `changeSessionId`), `XSRF-TOKEN` / `X-XSRF-TOKEN`, `ActiveUserCheckFilter`, `/api/v1/users/**` restricted to `ADMIN` (`OPERATOR` receives `403`, verified HTTP `200`/`403`), verified in [SecurityConfig.java](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/security/SecurityConfig.java).
4. **Immutable Safeguards:** Flyway `V1`–`V6`, `ddl-auto=validate`, scheduler locks outside HTTP calls, lease expiry sweeps, worker fencing, and Model C SHA-256 verification remain unmodified.

---

## 6. Critical Model C & Sensor-Data Findings (Expanded Summary)

| Finding | Technical Defect | Empirical Proof | Risk Before Hardware |
|---|---|---|---|
| **1. Flatline Signals** | Zero stuck-sensor rejection rule in `evaluate_channel_quality`; Model C linear weights (`spo2_mean=+1.653`, `spo2_min=-4.893`, `spo2_std=-1.851`) extrapolate statically when `std=0` | Retest: `B1 97/64 -> 0.080353`, **`B2 88/72 -> NORMAL (0.129899)`**, **`B3 50/30 -> NORMAL (0.000280)`**, `B4`/`B5`/`B8 w0` all `VALID` | Probe-off / frozen sensor telemetry or static sustained hypoxemia produces false `NORMAL` reassurance |
| **2. Noise Robustness** | Heavy continuous stochastic/1/f noise passes quality gate as `VALID`, inflating `hr_range`/`spo2_std` | Retest `B6_HEAVY_NOISE_1F`: `VALID` -> **`APNEA_EVENT (0.999228)`** on `97%/64 BPM` baseline | Motion artifacts trigger severe false-positive alarms |
| **3. Partial-Null Aggregation** | `build_1hz_causal_grid` applies **row-level** last-write-wins `(measured_at, received_at, id)`, overwriting both arrays per row | Retest `C1`: `(NULL, 70.0)` wiped valid `96.5%` SpO₂ -> `SPO2:REJECT_EMPTY`; `C2`: `(95.5, NULL)` wiped valid `68.0` HR -> `HR:REJECT_EMPTY` | Asymmetric multi-characteristic BLE packets cause massive artificial window drops |
| **4. Input-Range Inconsistency** | `IngestionService` `[40,100]` / `[20,250]` accepts values that AI `signal_processing` `[50,100]` / `[30,220]` drops to `NaN` (`REJECT_EMPTY`); `signalQuality` forced `null` | Retest `B9`: `SpO2=45%` accepted `60/60` by Backend -> `SPO2:REJECT_EMPTY` in AI | Operators see valid DB readings while AI reports `REJECT_EMPTY` (hiding true cause); HW SQI ignored |
| **5. Threshold / Confidence Serialization** | `ModelCInference` tests `prob >= 0.50` *before* `round(prob, 6)` in `ModelCEngine` / `PredictionService` | Retest `B10`: persisted `confidenceScore=0.5` with `COMPLETED / NORMAL` in PG | Paradoxical `50.0% -> NORMAL` UI display erodes operator trust |
| **6. Calibration & Independent Validation** | `100%` of 50-patient `Sleep_Apnea_Dataset` used to fit `model_c_pipeline.joblib`; zero calibration stage (internal OOF `ECE=8.03%`, slope `0.8594`) | Step 2F Inventory & Calibration Analysis (`NOT VERIFIED`) | **Five distinct claims must never be conflated:** (1) deterministic code reproducibility [`VERIFIED`], (2) historical 5-fold CV internal score, (3) unseen-cohort predictive generalization [`NOT VERIFIED`], (4) probability calibration [`NOT ESTABLISHED`], (5) clinical safety/diagnostic validity [`NOT VERIFIED`] |
| **7. Delayed Hardware Data** | `clockSkew=10s` blocks historical backlog; fixed `graceLag=3s` writes immutable `REJECT_EMPTY` windows before BLE bursts `>3s` late synchronize | Step 2G `phys_60s_cases` empty-window lock-in + `IngestionService.java:164` | Transient Bluetooth disconnects trigger permanent blind spots upon reconnect |

---

## 7. Pre-Hardware Readiness Matrix Summary

Full 15-category matrix is published in [SOMNISENSE_PRE_HARDWARE_READINESS_MATRIX.md](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_PRE_HARDWARE_READINESS_MATRIX.md):
- **`VERIFIED` (3):** Software architecture, Model C reproducibility, Security, plus Fault recovery (**4 total `VERIFIED`**).
- **`VERIFIED WITH LIMITATIONS` (5):** Backend, Database, Frontend, AI service, Input validation, Delayed data handling (**6 total `VERIFIED WITH LIMITATIONS`** — note: let's check exact row count in matrix: Architecture, Fault Recovery, Model C Reproducibility, Security = 4 `VERIFIED`; Backend, DB, Frontend, AI Service, Input Validation, Delayed Data = 6 `VERIFIED WITH LIMITATIONS`; Model Predictive Validation, Hardware Compatibility, Clinical Validation = 3 `NOT VERIFIED`; Signal Quality, Sensor Aggregation = 2 `FAILED`; total `4+6+3+2 = 15`).
- **`NOT VERIFIED` (3):** Model predictive validation, Hardware compatibility, Clinical validation.
- **`FAILED` (2):** Signal quality, Sensor aggregation.

---

## 8. Prioritized Engineering Roadmap (Phases 3A–3E)

> **Provisional Targets Notice:** All numerical thresholds below are **provisional engineering targets** pending empirical validation against captured hardware/PSG cohorts—none represent established clinical standards. Model C `v1.0.0` remains strictly frozen until an authorized, separately versioned model milestone.

### Phase 3A — Sensor Data Contract and Aggregation *(Hardware Bench Blocker)*
- **Prerequisites:** Frozen `v1.0.0` baseline intact; sign-off on Step 2H findings.
- **Scope & Deliverables:** Define unified `SENSOR_CONTRACT` (`SpO2`/`HR` storage vs Model domain bounds + non-empty `OUT_OF_MODEL_RANGE` error codes + SQI schema); refactor `build_1hz_causal_grid` to **channel-wise merge** preserving latest valid channel independently; define explicit null-overwrite policy and `graceLag`/backfill window semantics per `SourceType` (`SIMULATED` vs `PHYSICAL`).
- **Testing & Acceptance Criteria:** Automated unit + E2E tests covering Step 2G `C1–C5` and `B9`: `C1`/`C2` preserve non-null channels (`100%` recovery where prior channel valid), `B9` (`45%` SpO₂) distinguishes `OUT_OF_MODEL_RANGE` from `REJECT_EMPTY`, late `15s` burst evaluates without premature `REJECT_EMPTY`.
- **Exit Gate:** `0` channel clobbering on `C1/C2`, aligned error codes across Java & Python, all 228+ tests green.

### Phase 3B — Sensor Quality Engine *(Hardware Bench Blocker)*
- **Prerequisites:** Phase 3A merged and verified.
- **Scope & Deliverables:** Decoupled `sensor_health` pre-inference layer ahead of `model_c_pipeline.joblib`:
  - Flatline / stuck-sensor check (provisional engineering targets: flag single-channel freeze when `HR` zero-diff `>= 45s`, or `SpO2` constant `std=0` coupled with co-occurring constant `HR` or extended `>= 180s` context freeze or low constant `<= 90%`, protecting legitimate calm `97%` NREM sleep quantization).
  - Noise & motion-artifact slew-rate gating (provisional targets: unphysiological `|dSpO2/dt|`, `|dHR/dt|`, excessive spike density -> `DEGRADED`/`REJECTED` before rolling baseline).
  - Drift & stale/disconnect classification distinctly typed vs physiological desaturation.
- **Testing & Acceptance Criteria:** Replay `B1–B8` + calm real-patient NREM PSG epochs: `B2` (`88%` flatline), `B3` (`50%`), and `B6` (`1/f` noise) blocked from `NORMAL`/`APNEA_EVENT` emission while maintaining provisional `FRR < 1%` on valid calm NREM epochs and `>= 98%` clean `severe_osa` pass rate.
- **Exit Gate:** Controlled disturbance suite passes with zero `B1–B3` static hypoxemia misclassifications and zero `B6` noise false positives.

### Phase 3C — Prediction Semantics & UI Consistency
- **Prerequisites:** Can execute alongside Phase 3A/3B.
- **Scope & Deliverables:** Unify pre-serialization threshold check vs `6`-decimal `BigDecimal` persistence (`PredictionService.java`, `ModelCEngine.py`, UI formatter) without altering `v1.0.0` `0.50` decision boundary; document `confidenceScore` explicitly in UI tooltips as uncalibrated score; test explicit `NEEDS_REVIEW` / `ERROR` / `OPERATOR` UI paths in Playwright.
- **Testing & Acceptance Criteria:** `0` occurrences of `50.0% + NORMAL` display mismatch across `[0.4999990 .. 0.5000010]`; interactive Playwright `OPERATOR` RBAC + `B10` boundary check pass.
- **Exit Gate:** Full API/DB/UI boundary consistency verified; `button.jsx:56` lint resolved cleanly in UI cleanup.

### Phase 3D — Independent Model Validation, Calibration & Versioning *(Clinical Gate)*
- **Prerequisites:** Ethical/data-use access to external PSG datasets; Phase 3A–3C complete for end-to-end replay.
- **Scope & Deliverables:**
  - Keep `phase7_model_c:1.0.0` frozen; evaluate it unchanged on external held-out labelled PSG cohorts (`SHHS`, `MESA`, `UCDDB`) on patient-disjoint splits.
  - Measure AUROC, AUPRC, sensitivity, specificity, subgroup metrics, and reliability curves (`ECE`, calibration slope/intercept).
  - Separately authorize `v2` development (multi-version manifest registry + shadow scoring via `model_version` key + post-hoc Platt/isotonic calibration research on held-out calibration folds). Provisional clinical-research target: **`ECE <= 3%`**, slope within `[0.90, 1.10]`.
- **Exit Gate:** Published external validation dossier before any human/clinical trial submission.

### Phase 3E — Pre-Hardware Testing & Adapter Readiness
- **Prerequisites:** Phases 3A–3C implemented and green.
- **Scope & Deliverables:** Deterministic hardware replay harness simulating BLE jitter, delayed batch syncs, asymmetric `(SpO2, NULL)`/`(NULL, HR)` streams, mid-night disconnects/reconnects, probe-off flatlines, motion bursts, and multi-hour stability soak; device gateway auth/rate-limit hardening.
- **Acceptance Criteria:** `100%` of hardware fault-injection profiles classified accurately without DB locks, stale-generation leaks, or `REJECT_EMPTY` premature lockouts.
- **Exit Gate:** Formal **Bench Hardware Sign-Off** authorizing Phase 4 physical sensor bench integration.

---

## 9. Next-Milestone Acceptance Gates

Before connecting physical pulse-oximeter / wearable hardware telemetry to SOMNISENSE:
1. **Gate 1 (Contract & Merge):** Phase 3A canonical bounds, `OUT_OF_MODEL_RANGE` codes, channel-wise 1 Hz aggregation, and late-data backfill rules pass automated & live E2E tests.
2. **Gate 2 (Sensor Quality):** Phase 3B flatline + continuous-noise + drift gates block `B1–B3`/`B6` artifacts cleanly on live scheduler runs while proving low false-rejection on calm PSG physiology.
3. **Gate 3 (Serialization & UI):** Phase 3C resolves `50.0% / NORMAL` edge rendering, clears `button.jsx:56` lint, and passes `OPERATOR` + boundary Playwright checks.
4. **Gate 4 (Bench Replay):** Phase 3E realistic hardware-emulator soak passes stability and fault-recovery checks with Model C `v1.0.0` hashes still verified or a cleanly versioned manifest promoted.

*(Separate Gate 5 — Phase 3D external PSG validation & calibration + paired human study — remains mandatory before any patient-facing or clinical use.)*

---

## 10. Final Readiness Verdict

**Verdict:** **`NOT READY FOR HARDWARE INTEGRATION`**

**Audited Rationale:** SOMNISENSE's Stage 4 distributed software platform (architecture, Spring Boot APIs, PostgreSQL V1–V6, scheduler/fencing/retry recovery, React frontend, and deterministic `phase7_model_c:1.0.0` execution) is technically validated under synthetic workloads. However, targeted Step 2G forensic retests proved **`FAILED`** hardware-facing **signal-quality** and **partial-null sensor aggregation** behaviors alongside an **unreconciled input-range contract**, **strict 3-second delayed-data window lockout**, and **`NOT VERIFIED` independent clinical validation and calibration**. Connecting physical hardware directly to the current baseline would misclassify sensor faults (`88%/50%` flatlines -> `NORMAL`, motion noise -> `0.9992 APNEA_EVENT`) and drop asymmetric wearable packets (`REJECT_EMPTY`). **Phases 3A, 3B, 3C, and 3E must be completed to unlock controlled non-clinical hardware bench testing, and Phase 3D is additionally required before any clinical or patient-facing deployment.**
