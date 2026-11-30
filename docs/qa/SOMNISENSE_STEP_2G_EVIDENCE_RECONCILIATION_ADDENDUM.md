# SOMNISENSE — STEP 2G POST-CAMPAIGN EVIDENCE RECONCILIATION ADDENDUM

| Field | Value |
|---|---|
| **Document ID** | STEP-2G-RECONCILIATION-ADDENDUM-001 |
| **Audit Date** | 2026-11-27 |
| **Repository** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Branch / HEAD** | `stage4/continuous-monitoring-simulator` / `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Primary Report Audited** | [`SOMNISENSE_STEP_2G_STRESS_PERFORMANCE_VALIDATION_REPORT.md`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_STRESS_PERFORMANCE_VALIDATION_REPORT.md) |
| **Campaign Raw Evidence** | [`step2g_raw_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/step2g_raw_results.json) |
| **Forensic Retest Evidence** | [`retest_forensic_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/retest_forensic_results.json) |
| **Phase A Matrix Artifact** | [`phase_a_raw_audit_matrix.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/phase_a_raw_audit_matrix.json) |
| **Reassessed Campaign Verdict** | **STEP 2G PARTIAL PASS — VERIFIED SOFTWARE LIMITATIONS** |

---

## 1. Executive Audit Findings

A forensic audit of `step2g_raw_results.json`, the campaign runner (`step2g_campaign.py`), backend/AI/simulator source code, and an isolated targeted PostgreSQL 19 retest (`20` sessions, `66` predictions, `16` controlled physical sessions) identified and resolved all seven discrepancies (**Issues A–G**) plus **four additional reporting errors** in the initial Step 2G report:

1. **Issue A (API-DB Parity — 62/62 mismatches):** Caused 100% by `step2g_campaign.py` passing `size=200` to `GET /api/v1/sessions/{sessionId}/predictions`, which is rejected with **HTTP `400 Bad Request` (`VALIDATION_FAILED`)** because [`PredictionController.java`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/controller/PredictionController.java#L39-L45) enforces `@Max(100)`. The report's teardown timing-window claim was unsupported. Targeted retest with valid pagination (`size=50` and `size=2`) achieved **`66/66` (`100%`) record-level ID, status, class, quality, timestamp, and sort-order parity**.
2. **Issue B (`REJECT_EMPTY` on Physical Stress Tests):** Caused 100% by `step2g_campaign.py` provisioning `phys_120s_cases` and `phys_60s_cases`, sleeping **`140s` / `82s`** (exceeding the `60s` window + `3s` `graceLag`) *before* calling `POST /api/v1/ingestion/readings`. `SlidingWindowScheduler` evaluated all empty windows as `REJECT_EMPTY` and froze immutable `predictions` rows prior to ingestion. Under corrected real-time ingestion (`< 60s`), all **10/10** physical stress cases + `B7B_GRADUAL_DRIFT` reached `ModelCEngine` cleanly: flatlines passed as **`VALID`** and scored **`NORMAL`** even at **`88%` (`0.129899`)** and **`50%` (`0.000280`)**, continuous 1/f noise shifted a normal baseline to **`APNEA_EVENT` (`0.999228`)**, and `45%` SpO₂ demonstrated the `[40, 100]` vs `[50, 100]` range-guard mismatch (`60/60` ingested -> `SPO2:REJECT_EMPTY`).
3. **Issue C (Partial-Null & Duplicate-Bucket Aggregation):** In the original run, `P7_NULL_SPO2_OVER`, `P7_NULL_HR_OVER`, and `P7_SUBSEC_DUPKEYS` also evaluated empty before ingestion. Retested live on time: row-level last-write-wins `(measured_at ASC, received_at ASC, id ASC)` in [`signal_processing.py`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L105-L116) **destroyed the valid channel** whenever a later reading at the same timestamp carried `null` for that channel (`C1`: `SPO2:REJECT_EMPTY`, `C2`: `HR:REJECT_EMPTY`).
4. **Issue D (`inference_window_jobs` Count `0` During Soak vs `16` at End):** Expected schema behavior by design, not lost tracking. [`InferenceWindowJob`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/entity/InferenceWindowJob.java#L16) is a **failure/retry state table**, not a per-window job ledger. Attempt-1 successes persist directly to `predictions` without creating job rows (`0` jobs during healthy Stages A–D & Soak). Only Phase 8 AI outages created the `16` job rows (`2 FAILED_EXHAUSTED`, `14 SUCCEEDED`). Empirically proven on isolated trace session `D_JOB_TRACE` (`2 preds / 0 jobs` -> AI outage -> `1 RETRY_WAIT` -> AI recovery -> `1 SUCCEEDED` + `7 preds`).
5. **Issue E (`soak_test.sim_worker_db_access = 11` vs `reconciliation.sim_database_access = false`):** Harness key misnaming at `step2g_campaign.py:2168`, which assigned `soak_sim_snap.get("activeRuns")` (`10` soak + `1` UI control = `11` runs) to `"sim_worker_db_access"`. `simulator-worker` has **zero DB drivers** and **zero DB sockets** (`databaseAccess: false`).
6. **Issue F (`Stage B +2`, `Stage C +4`, `Stage D +2` DB Reading Deltas & `1` Rollback):** Pre-stop `get_sim_worker_status()` snapshot at `step2g_campaign.py:1377` ran *before* the sequential `stop_sim()` loop across `3/7/10` active `1 Hz` sessions; `+2/+4/+2` readings arrived during the stop loop and were strictly scoped to those sessions (`0` cross-session leaks, `0` duplicate keys). Across the entire `50,667`-commit run, `0` rollbacks occurred during Baseline and Stages A–D; `1` rollback (`0.002%`) occurred during Phases 5–11 without data loss (exact Phase 5–11 trigger not individually pinpointed, while a targeted `409 STALE_WORKER_GENERATION` test yielded `delta = 0`).
7. **Issue G (Relaxed `cnt_120 >= 2` -> `cnt_120 >= 1`):** `_gen_noise_then_clean` only provided `[T0, T0+120)` data, so only **1** `60s` window ended cleanly at `T0 + 120s` (`[T0+60, T0+120)`). `cnt_120 >= 1` matched the single valid `120s` target window (though both runs pre-emptively evaluated empty DB windows due to Issue B).
8. **Additional Reporting Corrections (Phase A):** Stage A dashboard P95 was **`37.349 ms`** (`37.35 ms`), misreported as `4.51 ms` (which was Baseline Health P95); `PRESET_NOISY` confidence was **`0.976689`** (`0.9767`), misreported as `0.9769`; `PRESET_CLEAN/DEFAULT/NOISY` ran **`severe_osa`** (so `APNEA_EVENT` `~0.98` was expected, making `W-2G-03` factually misattributed); and Playwright UI Check 1 recorded `finding5_ui_contains_50pct = false` and `finding5_ui_contains_normal = false`, which were omitted from the initial report.

---

## 2. Phase A — Raw Evidence Audit Matrix

| Metric / Claim | Reported Value | Recalculated Raw Evidence (`step2g_raw_results.json`) | Discrepancy / Root Cause | Disposition |
|---|---|---|---|---|
| Campaign End Time (UTC) | `14:54:19` | `2026-11-27T14:54:39.120080Z` | `20s` transcription error | Minor factual error |
| Stage A Dashboard P95 (ms) | `4.51` | **`37.349` (`37.35 ms`)** | Copied Baseline Health P95 (`4.511 ms`) | **Misreported** |
| Stage B/C/D Dashboard P95 (ms) | `32.49` / `40.75` / `38.47` | `32.489` / `40.750` / `38.467` | Exact | **Verified** |
| `PRESET_NOISY` Confidence | `0.9769` | **`0.976689` (`0.9767`)** | `0.0002` transcription typo | Minor factual error |
| `PRESET_CLEAN/DEFAULT/NOISY` Scenario | Implied false-positive limitation (`W-2G-03`) | Script (`line 1544`) ran **`severe_osa`** | Harness scenario not logged in JSON; `APNEA_EVENT` expected | **Misattributed (`W-2G-03`)** |
| Finding 5 UI Verification (`UI-1`) | Omitted from report | `finding5_ui_contains_50pct: false`, `finding5_ui_contains_normal: false` | Blocked by Issue B (`REJECT_EMPTY` on `P6F5_THRESHOLD`) | **Omitted Failure** |
| Total Soak Duration & Throughput | `907.66s`, `9,090` readings, `850` preds | `907.66s`, `9,090` (`10.01/s`), `850` (`0.9365/s`) | Exact | **Verified** |
| Soak CPU Avg / Peak / Min Free RAM | `12.29%` / `29.48%` / `5,018.80 MB` | `12.29%` / `29.48%` / `5,018.80 MB` (`182` samples) | Exact | **Verified** |
| Prediction Breakdown Sum | `438+630+107+2 = 1,177` | `1,177` | Exact | **Verified** |
| Final DB Buffer Hit Ratio | `99.998%` | `1,569,406 / (1,569,406 + 34) = 99.9978%` | Exact | **Verified** |
| API-to-DB Parity Mismatches | `62/62` ("teardown timing") | `62` mismatches, `0` matched (`size=200` -> `400 Bad Request`) | Invalid `@Max(100)` page size in harness | **False Root Cause** |
| Physical Stress Cases (`16` sessions) | `REJECT_EMPTY` ("quality gate filtered input before Model C") | All `16` evaluated **before ingestion** (`sleep(82s/140s)`) | Script evaluated empty windows before upload | **False Conclusion** |
| Soak `sim_worker_db_access` | `11` (not explained in report) | `soak_sim_snap.get("activeRuns") == 11` | Misnamed JSON key in `step2g_campaign.py:2168` | **Harness Bug** |

---

## 3. Forensic Investigation of Issues A–G

### Issue A — API-to-Database Parity

- **Root Cause:** [`PredictionController.list`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/controller/PredictionController.java#L39-L44) enforces `@RequestParam(defaultValue = "20") @Min(1) @Max(100) int size`. `step2g_campaign.py` line `2204` requested `?page=0&size=200`, triggering HTTP **`400 Bad Request`** (`VALIDATION_FAILED`: `size must be less than or equal to 100`) via [`GlobalExceptionHandler`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/common/exception/GlobalExceptionHandler.java#L74-L87). Line `2205` mapped non-200 responses to `api_cnt = -1`, generating `62` artificial mismatches and `0` matched predictions.
- **Targeted Retest Proof (`retest_forensic_results.json`):**
  1. Re-probed `?page=0&size=200` on `A_1_normal`: confirmed HTTP **`400`**, `code="VALIDATION_FAILED"`, `field="size"`, `"must be less than or equal to 100"`.
  2. Ran quiescent multi-session reconciliation across **20 sessions** (`4` simulated + `16` physical) using valid pagination (`size=50` + multi-page `size=2` check on 7-prediction sessions):

| Metric | Retest Result |
|---|---|
| Sessions tested | **20** (`A_1_normal`, `A_2_severe`, `A_3_modera`, `D_JOB_TRACE`, + `16` physical) |
| Database predictions queried (`window_end DESC, processed_at DESC, id ASC`) | **66** |
| Public API predictions fetched (`size=50`) | **66** |
| Matched Prediction IDs | **66 / 66 (`100%`)** |
| Unmatched IDs | **0** |
| Status / Class / Quality Mismatches | **0** |
| Window Timestamp Mismatches | **0** |
| Sort-Order Exact Match | **20 / 20 sessions (`100%`)** |
| Small-Page (`size=2`, pages `0` & `1`) Pagination Check (`A_1`–`A_3`) | **3 / 3 PASS** |
| Delayed writes observed after quiescence | **None** |

---

### Issue B — `REJECT_EMPTY` in Physical Signal Stress Tests

- **Root Cause:** In `step2g_campaign.py`:
  1. `phys_120s_cases` were provisioned at `t = 0s`; `phys_60s_cases` at `t = 58s`.
  2. `time.sleep(72.0)` (line `1570`) + simulator preset stop + `time.sleep(10.0)` (line `1576`) elapsed **`82s` after `phys_60s_cases` start** and **`140s` after `phys_120s_cases` start** *before* line `1609` uploaded any readings.
  3. Meanwhile `SlidingWindowScheduler` (`graceLag=3s`) evaluated `[started_at, started_at+60)` at `~t0+63s`, observed `0` DB rows, and persisted immutable `REJECTED / SPO2:REJECT_EMPTY;HR:REJECT_EMPTY` predictions (`ux_predictions_session_model_window`). Subsequent late uploads never triggered re-evaluation of already-persisted windows.
- **Targeted Retest Proof (Real-Time Streamed Ingestion `< clockSkew=10s`, Completed Prior to `T0 + 60s + 3s`):**
  For every session, all `60` (`120` for `B8`) intended readings were accepted via `/api/v1/ingestion/readings`, verified in PostgreSQL `sensor_readings`, and cross-checked by passing the exact PostgreSQL rows through [`ModelCEngine`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/model_engine.py) locally (`0.0` discrepancy between live DB `predictions` and local forensic replay on every case):

| Case ID | Accepted / DB Rows | 1 Hz Grid Valid (`SpO2` / `HR`) | DB vs Local Replay Parity | Combined Quality | Inference Invoked? | Live Model C / DB Output (`w0` `[0,60)`, `w1` `[60,120)`) | Finding |
|---|---|---|---|---|---|---|---|
| `B1_FLAT_97_64` | `60 / 60` | `60 / 60` (`std=0.0 / 0.0`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.080353`)** | No flatline detector; passes `VALID` |
| `B2_FLAT_88_72` | `60 / 60` | `60 / 60` (`std=0.0 / 0.0`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.129899`)** | Constant hypoxemia (`88%`) scored `NORMAL` |
| `B3_FLAT_50_30` | `60 / 60` | `60 / 60` (`std=0.0 / 0.0`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.000280`)** | Extreme OOD linear extrapolation |
| `B4_FLAT_SPO2_VAR_HR` | `60 / 60` | `60 / 60` (`std=0.0 / 5.4327`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.106050`)** | Constant SpO₂ channel accepted |
| `B5_FLAT_HR_VAR_SPO2` | `60 / 60` | `60 / 60` (`std=3.454 / 0.0`) | Exact match | **`VALID`** | **Yes** | **`NEEDS_REVIEW` / `APNEA_EVENT` (`0.793791`)** | Constant HR passes; SpO₂ oscillation drives event |
| `B6_HEAVY_NOISE_1F` | `60 / 60` | `60 / 60` (`std=2.5693 / 11.7478`) | Exact match | **`VALID`** | **Yes** | **`NEEDS_REVIEW` / `APNEA_EVENT` (`0.999228`)** | Continuous 1/f noise produces extreme false positive |
| `B7_DRIFT_THEN_STUCK` | `60 / 60` | `60 / 60` (`std=2.4897 / 2.9876`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.484481`)** | Drift + plateau accepted; near threshold |
| `B7B_GRADUAL_DRIFT` | `60 / 60` | `60 / 60` (`std=1.9211 / 4.3661`) | Exact match | **`VALID`** | **Yes** | **`NEEDS_REVIEW` / `APNEA_EVENT` (`0.731003`)** | Slow drift (`98->91.5%`) triggers `APNEA_EVENT` |
| `B8_STUCK_RECOVERY` (`w0`) | `120 / 120` | `60 / 60` (`96.0 / 68.0`, `std=0`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.060216`)** | Stuck phase scored `NORMAL` |
| `B8_STUCK_RECOVERY` (`w1`) | `120 / 120` | `60 / 60` (`std=0.4718 / 2.8533`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.142175`)** | Oscillating recovery phase (`120` rows context) |
| `B9_RANGE_MISMATCH_45` | `60 / 60` | **`0 / 60`** (`SpO2` all `NaN`, `HR=68`) | Exact match | **`REJECTED`** | **No** | **`REJECTED` / `null` (`SPO2:REJECT_EMPTY`)** | Proves Ingestion `[40,100]` vs AI `[50,100]` gap |
| `B10_FINDING5_CAND` | `60 / 60` | `60 / 60` (`90.30..95.09%`) | Exact match | **`VALID`** | **Yes** | **`COMPLETED` / `NORMAL` (`0.5`)** | Confirms Step 2F rounding-order artifact live in DB |

---

### Issue C — Partial-Null and Duplicate-Bucket Aggregation

- **Root Cause in Step 2G:** Also pre-empted by `sleep(82s)` before ingestion (`REJECT_EMPTY` on empty DB).
- **Actual Code Behavior Verified by Targeted Retest (Cases A–E):**
  [`build_1hz_causal_grid`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L75-L118) sorts readings in `[context_start, window_end)` by **`(measured_at ASC, received_at ASC, id ASC, input_index ASC)`** and overwrites **both** `spo2_arr[bucket]` and `hr_arr[bucket]` on each sorted row (`last-write-wins` at row level):

| Test | Input Waves | Persisted DB Rows | 1 Hz Grid After Aggregation (`w0`) | Valid Channel Preserved? | Live Output & Winning Record Reason |
|---|---|---|---|---|---|
| **A (`C1_NULL_SPO2_SAME_TS`)** | W1: `(96.5, 68.0)` at `t+0.1s`; W2: `(NULL, 70.0)` at identical `t+0.1s`, later `received_at` | `120` (`60` + `60`) | `SpO2 = [null x 60]` (`0` valid), `HR = [70.0 x 60]` (`60` valid) | **NO — `SpO2` wiped to `NaN`** | **`REJECTED`** (`SPO2:REJECT_EMPTY`), inference skipped. W2 won via `received_at ASC` tie-breaker, clobbering W1 `SpO2`. |
| **B (`C2_NULL_HR_SAME_TS`)** | W1: `(96.5, 68.0)` at `t+0.1s`; W2: `(95.5, NULL)` at identical `t+0.1s`, later `received_at` | `120` (`60` + `60`) | `SpO2 = [95.5 x 60]` (`60` valid), `HR = [null x 60]` (`0` valid) | **NO — `HR` wiped to `NaN`** | **`REJECTED`** (`HR:REJECT_EMPTY`), inference skipped. W2 won via `received_at ASC` tie-breaker, clobbering W1 `HR`. |
| **C (`C3_SUBSEC_BUCKETS`)** | `c3a` `(96.0, 64.0)` at `+0.15s`; `c3b` `(91.0, 78.0)` at `+0.85s` | `120` (`60` + `60`) | `SpO2 = [91.0 x 60]`, `HR = [78.0 x 60]` | N/A | **`COMPLETED` / `NORMAL` (`0.089965`)**. `c3b` (`+0.85s`) won via `measured_at ASC`. |
| **D (`C4_DUP_KEYS`)** | `orig` `c4-{i}` `(97.0, 65.0)`; replay `c4-{0..29}` `(85.0, 95.0)` | `60` (`duplicates=30`, `rejected=0`) | `SpO2 = [97.0 x 60]`, `HR = [65.0 x 60]` | **Yes** | **`COMPLETED` / `NORMAL` (`0.078280`)**. PG `ON CONFLICT (device_id, reading_key) DO NOTHING` preserved first write. |
| **E (`C5_CONCURRENT_DELAYED`)** | 4-thread OOO `c5a` (`+0.70s`, `96.0/66.0`) + replay (`10` dups); delayed wave (`+0.20s` `89.0/82.0` on `0..29`, `+0.70s` `93.0/74.0` on `30..59`) | `120` (`dups=10`) | `0..29 = (96.0, 66.0)`; `30..59 = (93.0, 74.0)` | Determinism verified | **`COMPLETED` / `NORMAL` (`0.207181`)**. On `0..29`, earlier `measured_at` (`+0.2s`) sorted before `+0.7s` despite later `received_at`, so `c5a` won; on `30..59`, equal `measured_at` (`+0.7s`) used `received_at ASC`, so delayed `c5s` won! |

---

### Issue D — Inference Job & Prediction Count Reconciliation

- **Explanation (Proven by Source & Runtime Retest):**
  `inference_window_jobs` stores **only retryable/failed window tracking records**, never attempt-1 successes:
  1. In [`SlidingWindowScheduler.java`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/ai/service/SlidingWindowScheduler.java#L380-L405), when a forward window succeeds on attempt 1, `inferenceJobService.recordSuccess(...)` calls `predictionService.recordPrediction(...)` and executes `jobRepository.findBySessionIdAndModelVersionAndWindowStartAndWindowEnd(...).ifPresent(...)` ([`InferenceJobService.java`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/prediction/service/InferenceJobService.java#L76-L85)). Since no prior failure existed, no `inference_window_jobs` row is created.
  2. When AI fails transiently or terminally, `recordRetryableFailure` / `recordNonRetryableFailure` creates an `inference_window_jobs` row (`RETRY_WAIT` or `FAILED_EXHAUSTED`).
  3. Thus, in Step 2G Stages A–D and the 15-min Soak (zero AI outages), `jobs_created = 0` while `1,177` predictions accumulated. During Phase 8 (`8A` short outage + `8B` ~150s outage), forward windows queued while AI was down created **`16`** jobs: the oldest **`2`** (`8B`) exhausted 4 attempts -> `FAILED_EXHAUSTED` + `2` `ERROR` predictions; the newer **`14`** recovered to `SUCCEEDED` once AI restarted.
- **Targeted Retest Proof (`D_JOB_TRACE`):**
  - **T+76.41s (Healthy):** `predictions_count = 2`, **`jobs_count = 0`**.
  - **T+83.65s (During AI Stop):** Window `[20, 80)` created **`1 RETRY_WAIT` job** (`attempt_count = 1`), `predictions_count = 2`.
  - **T+94.73s (Post AI Restart):** Retry succeeded (`RETRY_WAIT -> SUCCEEDED`, `attempt_count = 2`), `predictions_count = 4`.
  - **Final Mapping:** `7` prediction windows (`[0,60)..[60,120)`) <-> `1` durable job (`[20,80)` `SUCCEEDED`, `attempt_count = 2`).

---

### Issue E — Simulator Database Access Telemetry

- **Root Cause:** `step2g_campaign.py` line `2168` contained a misnamed assignment:
  `"sim_worker_db_access": soak_sim_snap.get("activeRuns")`
  At the end of the 15-minute soak (line `2120`), `10` soak sessions + `1` UI control session (`UI_CTL`) were active on `/internal/sim/status`, yielding **`activeRuns = 11`**, which the script wrote to `soak_test.sim_worker_db_access`. Conversely, `reconciliation.sim_database_access = false` queried `GET /internal/sim/health` (`databaseAccess: false`).
- **Verification of Zero DB Access:**
  - [`simulator-worker/requirements.txt`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/simulator-worker/requirements.txt): `fastapi`, `uvicorn`, `pydantic`, `numpy`, `httpx`, `pytest` — zero PostgreSQL drivers.
  - [`simulator-worker/app/config.py`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/simulator-worker/app/config.py): holds only `SIM_WORKER_INTERNAL_KEY`, `INGESTION_API_KEY`, `BACKEND_BASE_URL` — zero DB URL/credentials.
  - **Live Retest Telemetry:** `pg_stat_activity` showed only `PostgreSQL JDBC Driver` (backend pool) + `psql` (harness); `Get-NetTCPConnection` on live `simulator-worker` PID `5156` showed zero PostgreSQL sockets; `/internal/sim/health` returned `databaseAccess: false`.

---

### Issue F — Reading Count Deltas (`+2` / `+4` / `+2`) & Single Transaction Rollback

- **Reading Count Deltas:**
  In `step2g_campaign.py`, line `1377` called `get_sim_worker_status()` *before* sequentially calling `client.stop_sim(...)` and `client.end_session(...)` (lines `1381–1388`). While the sequential stop loop executed HTTP calls across `3`, `7`, and `10` `1 Hz` sessions (`1.0s` flush interval), `+2` (Stage B: `268 -> 270`), `+4` (Stage C: `703 -> 707`), and `+2` (Stage D: `1,101 -> 1,103`) genuine additional steps flushed to PostgreSQL. Line `1396` filtered strictly by `WHERE session_id IN ({ses_ids_sql})`. Hence `0` duplicate keys (`0`), `0` cross-session leaks, and `0` data corruption — it was a pre-stop snapshot timing skew.
- **Single Transaction Rollback (`1` across `50,667` commits):**
  Raw telemetry proves `0` rollbacks during Baseline (`163` commits) and Stages A–D (`729 + 1,168 + 2,492 + 3,667` commits = `8,056` stage commits). The single rollback (`0.002%`) occurred during Phases 5–11 (which included `8C` worker kill, `8D` hard `taskkill /F` on the live backend JVM while HikariCP connections were active, and rejected ingestion probes). A targeted `409 STALE_WORKER_GENERATION` test inside `@Transactional IngestionService.ingest()` yielded `delta_from_stale_post = 0` rollbacks in `pg_stat_database` (`0` rows written, `0` data loss). Exact assignment of the historical single Phase 5–11 rollback to one specific call cannot be reconstructed post-teardown and is reported honestly as occurring in Phases 5–11 without data loss.

---

### Issue G — Relaxed Test Assertion (`cnt_120 >= 2` -> `cnt_120 >= 1`)

- **Context (`step2g_campaign.py:1695–1701`):**
  `phys_120s_cases[0]` (`P6D_NOISE_RECOVERY`) only supplied **120** readings spanning `[T0, T0+120)`. Under `60s` window duration and `10s` stride, only **one** evaluation window covers `[T0+60, T0+120)` with `window_end >= started_at + 119s` using supplied data (`w1`: `window_end = T0+120s`). A second window matching `window_end >= started_at + 119s` (`[T0+70, T0+130)`) falls outside the 120s dataset. Changing `cnt_120 >= 2` to `cnt_120 >= 1` aligned the completion check with the single intended 120s window (`w1` at line `1719`), losing zero intended signal coverage—though as proven in Issue B, the original run still waited on empty-DB `REJECT_EMPTY` predictions due to the `140s` pre-ingestion sleep.

---

## 4. Phase B — Revised Signal-Quality Assessment (Step 2F & Verified Step 2G Combined)

| Case / Scenario | Source | Ingestion Accepted | DB Persisted | 1 Hz Eval Grid Populated | Input Quality | Inference Invoked | Actual Model C Output (`status` / `class` / `score` / `err`) | Verified Engineering Interpretation |
|---|---|---|---|---|---|---|---|---|
| `sim_normal_sleep` (`CLEAN`/`DEFAULT`) | 2F / 2G Retest | 100% | Yes | 60/60 `VALID` | `VALID` | **Yes** | `COMPLETED / NORMAL` (`~0.17–0.25`) | Clean baseline behaves safely |
| `sim_severe_osa` (`CLEAN`/`DEFAULT`/`NOISY`) | 2F / 2G | `131` (preset) | Yes | 60/60 `VALID` | `VALID` | **Yes** | `NEEDS_REVIEW / APNEA_EVENT` (`0.96–0.98`) | **True-positive scenario** (originally misattributed in `W-2G-03`) |
| `PRESET_TRANSIENT_DROPOUT` (`normal_sleep`) | 2G | `131` | Yes | Partial (`8s` gap) | `DEGRADED` | **No** | `REJECTED / null` (`SENSITIVITY_ONLY_GAP_8S`) | Correctly gated (`0` leaks) |
| `PRESET_DEGRADED` (`42%` cov) / `PROLONGED_DISCONNECT` (`35s` gap) | 2F / 2G | `131` | Yes | Insufficient / Gapped | `REJECTED` | **No** | `REJECTED / null` (`REJECT_*`) | Correctly gated (`0` leaks) |
| `B1_FLAT_97_64` (Constant normal) | 2F / 2G Retest | `60/60` | `60` | `60/60` (`std=0`) | **`VALID`** | **Yes** | `COMPLETED / NORMAL` (`0.080353`) | **Gap: No stuck-sensor rejection rule** |
| `B2_FLAT_88_72` (Constant hypoxemia `88%`) | 2F / 2G Retest | `60/60` | `60` | `60/60` (`std=0`) | **`VALID`** | **Yes** | **`COMPLETED / NORMAL` (`0.129899`)** | **Verified Limitation: Severe flatline hypoxemia classified `NORMAL`** |
| `B3_FLAT_50_30` (Constant extreme `50%/30`) | 2F / 2G Retest | `60/60` | `60` | `60/60` (`std=0`) | **`VALID`** | **Yes** | **`COMPLETED / NORMAL` (`0.000280`)** | **Verified Limitation: OOD linear extrapolation** |
| `B4_FLAT_SPO2_VAR_HR` / `B5_FLAT_HR_VAR_SPO2` | 2G Retest | `60/60` | `60` | `60/60` | **`VALID`** | **Yes** | `NORMAL (0.10605)` / `APNEA_EVENT (0.793791)` | Single-channel freeze undetected |
| `B6_HEAVY_NOISE_1F` (Normal + Gaussian/1/f) | 2F / 2G Retest | `60/60` | `60` | `60/60` | **`VALID`** | **Yes** | **`NEEDS_REVIEW / APNEA_EVENT` (`0.999228`)** | **Verified Limitation: Continuous artifact shifts score to `0.9992`** |
| `B7_DRIFT_THEN_STUCK` / `B7B_GRADUAL_DRIFT` | 2G Retest | `60/60` | `60` | `60/60` | **`VALID`** | **Yes** | `NORMAL (0.484481)` / `APNEA_EVENT (0.731003)` | Drift patterns reach Model C; sensor drift unflagged |
| `B8_STUCK_RECOVERY` (`w0` stuck -> `w1` active) | 2G Retest | `120/120` | `120` | `60/60` both | **`VALID`** | **Yes** | `w0: NORMAL (0.0602)` -> `w1: NORMAL (0.1422)` | Transition works without crash; `w0` stuck unflagged |
| `B9_RANGE_MISMATCH_45` (`SpO2=45%, HR=68`) | 2G Retest | **`60/60`** | `60` | **`0/60 SpO₂`**, `60/60 HR` | **`REJECTED`** | **No** | `REJECTED / null` (`SPO2:REJECT_EMPTY`) | **Verified Limitation: `[40,100]` vs `[50,100]` guard mismatch** |
| `B10_FINDING5_CAND` (Borderline `< 0.50`) | 2F / 2G Retest | `60/60` | `60` | `60/60` | **`VALID`** | **Yes** | `COMPLETED / NORMAL` (**`0.5`** in DB!) | **Verified Limitation: Threshold vs 6-dp rounding mismatch** |
| `C1_NULL_SPO2_SAME_TS` / `C2_NULL_HR_SAME_TS` | 2F / 2G Retest | `120/120` | `120` | Wiped null channel (`0/60`) | **`REJECTED`** | **No** | `REJECTED` (`SPO2:REJECT_EMPTY` / `HR:REJECT_EMPTY`) | **Verified Limitation: Row-level LWW destroys valid channel** |
| `C3_SUBSEC_BUCKETS` / `C4_DUP_KEYS` / `C5_CONC_DLY` | 2G Retest | Deterministic | Yes | Deterministic | `VALID` | **Yes** | `0.089965` / `0.078280` / `0.207181` (`NORMAL`) | Ordering `(measured_at, received_at, id)` & key dedup confirmed |

### Explicitly Preserved Frozen Model C Limitations (From Step 2F, Confirmed Live in Step 2G Retest)

1. **No dedicated stuck-sensor / flatline detection established** (`std = 0` passes quality gate as `VALID`).
2. **High continuous noise sensitivity** (`B6_HEAVY_NOISE_1F` yielded `APNEA_EVENT` at `0.999228` on synthetic normal baseline).
3. **Ingestion/AI accepted-range mismatch** (`[40, 100]` / `[20, 250]` ingested vs `[50, 100]` / `[30, 220]` sanitized to `NaN`).
4. **Destructive row-level partial-null bucket overwrite** (`C1`/`C2` wipe valid channel values at shared timestamps/1s buckets).
5. **Uncalibrated probability outputs & pre-rounding threshold mismatch** (`confidenceScore` is raw logit probability, historical OOF `ECE = 8.03%`, and borderline scores can serialize as `0.5` alongside `NORMAL`).
6. **No independent clinical predictive validation** (50-patient cohort 100% consumed in frozen training; external generalization `NOT VERIFIED`).
