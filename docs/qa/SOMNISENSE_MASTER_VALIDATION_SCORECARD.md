# SOMNISENSE — MASTER VALIDATION SCORECARD (STEPS 1 & 2A–2H)

| Field | Value |
|---|---|
| **Document ID** | STEP-2H-MASTER-SCORECARD-001 |
| **Audit Date** | 2026-11-27 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Branch / HEAD** | `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Tracked Source Edits** | `0` (`git diff --stat` empty; only untracked `docs/qa/**` present) |
| **Frozen Model Target** | `phase7_model_c:1.0.0` (`model_c_pipeline.joblib` SHA-256 `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca`) |
| **Project Readiness Verdict** | **NOT READY FOR HARDWARE INTEGRATION** *(and strictly not validated for patient-facing or clinical use)* |

---

## 1. Campaign Step Progression & Governing Verdicts

| Step | Scope | Execution Method | Recorded Report Verdict | Audited Status & Key Evidence |
|---|---|---|---|---|
| **Step 1** | Pre-test repo, toolchain, Model C, config & port audit | Read-only static inspection | **PASS WITH WARNINGS** | Clean Git baseline (`63c0b30c`), port `8080` (`httpd.exe`) & `.venv` warnings identified ([Step 1 Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_SYSTEM_PRETEST_AUDIT.md)) |
| **Step 2A** | Python AI sidecar & simulator worker suites + smoke checks | `pytest -v -B` + non-destructive smoke scripts | **PASS WITH WARNINGS** | `7/7` AI + `10/10` Sim pytest (`1` Starlette deprecation warning/suite); `5/5` hashes verified ([Step 2A Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2A_PYTHON_VALIDATION_REPORT.md)) |
| **Step 2B** | Spring Boot backend + Flyway `V1`–`V6` + PostgreSQL 19.0 | `run_stage2_backend_tests.ps1` + Surefire XML reconciliation on isolated PG 19 | **PASS WITH WARNINGS** | **`201/201`** JUnit tests across `30` XML suites (`0` fails/skips), `9` SQL queries across `55` active sessions, Flyway PG 19/Mockito advisories ([Step 2B Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2B_BACKEND_VALIDATION_REPORT.md)) |
| **Step 2C** | React frontend Vitest, ESLint, `MOCK`/`LIVE` builds, security scan | `vitest`, `eslint`, `vite build --outDir %TEMP%`, bundle grep | **PASS WITH WARNINGS** | `10/10` Vitest (`4` files), `0` targeted Stage 4D ESLint issues (`1` pre-existing `button.jsx:56`), `MOCK`/`LIVE` builds clean, `0` leaked internal keys/ports ([Step 2C Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2C_FRONTEND_VALIDATION_REPORT.md)) |
| **Step 2D** | Live 5-service startup, health/ready, auth/CSRF, CORS, internal keys | Isolated `%TEMP%` PG 19 (`53385`), `8090`, `8095`, `8081`, `5173` HTTP probes | **PASS WITH WARNINGS** | **26/26** distinct HTTP probes passed (`7` health + `10` auth/CSRF + `3` CORS + `6` internal key auth) ([Step 2D Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2D_LIVE_SERVICE_VALIDATION_REPORT.md)) |
| **Step 2E** | Full-stack live E2E + Chromium Playwright responsiveness & recovery | 10 patients (`9 SIMULATED`, `1 PHYSICAL`), live scheduler & AI outage | **PASS WITH WARNINGS** | Gates `A–K` passed: `789` readings, `37/37` API-DB prediction parity, `6` quality presets, `RETRY_WAIT->SUCCEEDED`, desktop/tablet/mobile `scrollW==innerW`, `9` screenshots ([Step 2E Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2E_FULL_STACK_E2E_VALIDATION_REPORT.md)) |
| **Step 2F** | Dedicated frozen Model C structural, calibration, latency & OOD audit | Pipeline inspection, 14 quality-gate cases, 20 disturbance cases, historical OOF check | **TECHNICAL PASS — PREDICTIVE VALIDATION NOT VERIFIED** | Gates `A–H, K–M` passed; **Calibration `NOT ESTABLISHED`** (`ECE=8.03%`); **Independent Predictive Validation `NOT VERIFIED`** (`50/50` cohort consumed in training) ([Step 2F Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2F_MODEL_C_VALIDATION_REPORT.md)) |
| **Step 2G + Forensic Addendum** | Stress (1->10), 15-min soak, 4 faults, Playwright under load, & post-campaign retest | Isolated PG 19 (`65372`), `14,701` readings, `1,177` preds + isolated `20`-session retest (`61259`) | **PARTIAL PASS — VERIFIED SOFTWARE LIMITATIONS** *(corrected from `PASS WITH WARNINGS`)* | Concurrency, `907.66s` soak (`0` deadlocks), `8A–8D` faults, Playwright soak UI, `66/66` API-DB parity (`size=50`) & job lifecycle **PASS**; Physical flatlines (`B1–B3`), 1/f noise (`B6`), partial-null (`C1`/`C2`) **FAIL** ([Step 2G Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_STRESS_PERFORMANCE_VALIDATION_REPORT.md), [Addendum](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_EVIDENCE_RECONCILIATION_ADDENDUM.md)) |
| **Step 2H** | Final system audit & pre-hardware readiness consolidation | Cross-campaign evidence audit, baseline/hash check, readiness evaluation | **NOT READY FOR HARDWARE INTEGRATION** | Platform infra solid; hardware-facing sensor contract, aggregation & signal quality **FAILED** + ML clinical validation **`NOT VERIFIED`** ([Step 2H Audit Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2H_FINAL_SYSTEM_AUDIT_REPORT.md)) |

---

## 2. Consolidated Quantitative Metrics Scorecard

### 2.1 Automated Suite & Static Build Checks
| Component | Check | Passed / Measured | Warnings / Failures | Evidence |
|---|---|---:|---|---|
| **AI Service (`pytest`)** | Unit + FastAPI sidecar contract | **7 / 7** (`1.60 s` / `1.78 s`) | `1` Starlette `httpx2` warning | Step 2A, Step 2F |
| **Simulator Worker (`pytest`)** | Physics S1–S3, lifecycle & fencing | **10 / 10** (`4.75 s`) | `1` Starlette `httpx2` warning | Step 2A |
| **Backend (`mvnw test`)** | 30 JUnit XML suites vs PG 19.0 | **201 / 201** (`0` skip) | Flyway PG 19 / Mockito advisories | Step 2B |
| **Frontend (`vitest run`)** | 4 RTL/service unit files | **10 / 10** (`1.87 s`) | `0` failures | Step 2C |
| **Frontend (`eslint`)** | Targeted Stage 4D (`11` files) vs Full Repo | **0 / 11** errors; Repo exit `1` | Pre-existing `ui/button.jsx:56` only | Step 2C |
| **Frontend (`vite build`)** | `MOCK` & `LIVE` builds + secret scan | **2 / 2** exit `0` | `0` internal secrets/ports in LIVE `dist` | Step 2C |
| **Live Connectivity Probes** | Health, Auth/CSRF, CORS, Internal keys | **26 / 26** (`100%`) | `step2d_http_probes.log` printed `total=21` text literal | Step 2D |

### 2.2 Performance, Scaling, Soak & Latency (Corrected Metrics)
| Metric | Baseline (Step 2F / 2G) | Peak Load / Soak (Corrected Step 2G) | Source Proof |
|---|---|---|---|
| **Direct Model-Only Latency (`predict_observation`)** | Mean `0.5573 ms`, Max `1.4512 ms` (`1794.5/s`) | — | [`latency_benchmark.csv`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2f/latency_benchmark.csv) |
| **Full 360s `ModelCEngine` Sequential** | Mean `12.8664 ms`, P95 `18.0950 ms` (`77.7/s`) | — | Step 2F |
| **AI HTTP Concurrency Scaling (`1 -> 6` workers)** | Mean `9.485 ms` (warm 10) | `1`w: `33.88 RPS` -> `6`w: **`106.78 RPS`** (`46.70 ms` mean, `0` errors, parity OK) | [`step2g_raw_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/step2g_raw_results.json) |
| **Dashboard API P95 (`Stage A->D`: `1,3,7,10` sessions)** | `6.53 ms` (0 sessions) | **Stage A: `37.35 ms`** *(corrected from `4.51`)*; **B: `32.49 ms`**; **C: `40.75 ms`**; **D: `38.47 ms`** | [`phase_a_raw_audit_matrix.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/phase_a_raw_audit_matrix.json) |
| **15-Minute Soak (`10` concurrent sessions)** | — | **`907.66 s`** (0 aborts), **`9,090`** readings (`10.01/s`), **`850`** preds (`0.94/s`), `0/164` API errors | Step 2G Report & Raw JSON |
| **Soak System & Memory Footprint** | Free RAM `5,839.09 MB` | CPU Avg `12.29%` / Peak `29.48%`; Min Free RAM `5,018.80 MB`; Java `772.54->787.86 MB` (`+15.3 MB`) | [`step2g_raw_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/step2g_raw_results.json) |
| **Database Integrity (Step 2G Campaign)** | `163` commits | **`50,667` commits**, `0` deadlocks, `99.9978%` buffer hit, **`1` rollback** (Phases 5–11) | [`step2g_raw_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/step2g_raw_results.json) |
| **Fault Injection (`8A`–`8D`)** | — | **`4 / 4` PASS**: AI short/exhausted (`4` attempts `10s/30s/90s`), Sim fencing (`409 STALE_WORKER_GENERATION`), Backend restart | Step 2G Report |
| **API-to-DB Record Parity (Retest)** | — | **`66 / 66` (`100%`)** across `20` quiescent sessions (`size=50` & `size=2`); `size=200` rejected with `400 @Max(100)` | [`retest_forensic_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/retest_forensic_results.json) |

---

## 3. Critical Model C & Sensor-Data Findings Ledger

| ID | Domain | Verified Finding | Evidence Source | Required Action Phase |
|---|---|---|---|---|
| **Finding 1** | **Flatline / Stuck Sensors** | Constant `97/64` (`0.080353`), `88/72` (`0.129899`), and `50/30` (`0.000280`) pass quality gate as `VALID` and output `COMPLETED / NORMAL` | Step 2F & Step 2G Retest `B1–B5, B8` | **Phase 3B** |
| **Finding 2** | **Noise & Artifact Sensitivity** | Seeded Gaussian + 1/f continuous noise (`B6_HEAVY_NOISE_1F`) passes as `VALID` and triggers false-positive `APNEA_EVENT` (`0.999228`) | Step 2F & Step 2G Retest `B6` (`0.999228`) | **Phase 3B** |
| **Finding 3** | **Partial-Null Bucket Aggregation** | Row-level LWW in `build_1hz_causal_grid` lets later `(NULL, HR)` or `(SpO2, NULL)` in the same 1s bucket wipe the valid channel (`REJECT_EMPTY`) | Step 2F & Step 2G Retest `C1`, `C2` | **Phase 3A** |
| **Finding 4** | **Input-Range Inconsistency** | Backend `IngestionService` accepts `SpO2 [40,100]` / `HR [20,250]`, while AI `signal_processing` coerces `[40,50)` / `[20,30)` / `(220,250]` to `NaN` (`REJECT_EMPTY`); `signalQuality` forced `null` | `IngestionService.java:70-73`, `signal_processing.py:33-36`, Retest `B9` (`45%` SpO₂) | **Phase 3A** |
| **Finding 5** | **Threshold vs Rounding Consistency** | `ModelCInference` compares `prob >= 0.50` on unrounded `float64` before `round(prob, 6)`, persisting `0.500000` with `NORMAL` (`COMPLETED`) | Step 2F Sec 12 & Step 2G Retest `B10_FINDING5_CAND` (`0.5 / NORMAL`) | **Phase 3C** |
| **Finding 6** | **Calibration & Independent Validation** | Zero independent external labelled PSG set (`50/50` cohort used to train Model C v1.0.0); calibration not established (`ECE=8.03%`, slope `0.8594`) | Step 2F Sec 15–17 | **Phase 3D** |
| **Finding 7** | **Delayed / Out-of-Order Hardware Data** | Fixed `graceLag=3s` permanently writes immutable `REJECT_EMPTY` windows before buffered BLE bursts `>3s` arrive; `clockSkew=10s` limits late telemetry | `SlidingWindowScheduler.java`, `IngestionService.java`, Step 2G `phys_60s_cases` behavior | **Phase 3A / 3E** |

---

## 4. Explicit Unverified / Residual Evidence Boundaries

1. **Independent Predictive Generalization (`AUROC`, Sensitivity, Specificity on unseen patients):** **`NOT VERIFIED`** — zero unseen clinical labelled datasets in workspace.
2. **Clinical Probability Calibration:** **`NOT ESTABLISHED`** — `confidenceScore` is an uncalibrated raw logistic score.
3. **Physical Hardware Telemetry Compatibility:** **`NOT VERIFIED`** — zero physical oximeters/wearables tested; sensor bias, lag, averaging smoothing, and BLE drops uncharacterized.
4. **Post-Teardown Re-Audit of Historical Items:** The original 62-session `size=200` parity mismatch and exact isolation of the single non-lossy DB rollback (`1 / 50,667` in Phases 5–11) cannot be re-queried after cluster teardown (though targeted retest verified `66/66` parity & `409` non-rollback).
5. **Interactive Playwright UI Verification of `B10` (`50.0% / NORMAL`) & `OPERATOR` Browser Walkthrough:** Retest confirmed `0.5 / NORMAL` persisted in PostgreSQL (`B10`), and Step 2E verified `OPERATOR` RBAC via HTTP (`200`/`403`), but neither was re-executed as an interactive Chromium Playwright UI test.
