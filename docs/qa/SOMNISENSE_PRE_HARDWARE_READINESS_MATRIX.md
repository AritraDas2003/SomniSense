# SOMNISENSE — PRE-HARDWARE READINESS MATRIX

| Field | Value |
|---|---|
| **Document ID** | STEP-2H-PRE-HW-MATRIX-001 |
| **Date** | 2026-11-27 |
| **Baseline** | `stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Assessment Authority** | Steps 1, 2A–2G, Step 2G Reconciliation Addendum, Pre-Hardware Model C Roadmap |
| **Overall Verdict** | **NOT READY FOR HARDWARE INTEGRATION** *(and strictly NOT READY for patient-facing or clinical use)* |

---

## 1. Evidence-Grounded Readiness Matrix

Status taxonomy: `VERIFIED`, `VERIFIED WITH LIMITATIONS`, `NOT VERIFIED`, `FAILED`, `NOT APPLICABLE`.

| Category | Verified status | Outstanding issue | Required action | Severity | Hardware blocker? |
|---|---|---|---|---|---|
| **Software architecture** | **VERIFIED** | None breaking Stage 4 boundaries; `8080` host conflict avoided via `8081` config | Preserve strict separation (Spring Boot DB/API owner, Python AI inference-only, zero-DB simulator, React REST-only) | Low | **No** |
| **Backend** | **VERIFIED WITH LIMITATIONS** | (1) `IngestionService` `[40,100]/[20,250]` range differs from AI `[50,100]/[30,220]`; (2) `graceLag=3s` freezes `REJECT_EMPTY` on late hardware streams; (3) `signalQuality` field forced `null` | Implement canonical sensor measurement contract (`Phase 3A`) and hardware-appropriate `graceLag` / backfill policy (`Phase 3A/3E`) | High | **Yes** *(for physical ingestion edge cases)* |
| **Database** | **VERIFIED WITH LIMITATIONS** | `1` non-lossy rollback out of `50,667` commits in Phases 5–11 (exact trigger unisolated post-teardown); Flyway logs advisory notice that PostgreSQL `19.0` > verified v18 | Monitor rollback causes during Phase 3E soak; upgrade Flyway baseline in next planned dependency bump; keep `V1–V6` immutable | Low | **No** |
| **Frontend** | **VERIFIED WITH LIMITATIONS** | Pre-existing `src/components/ui/button.jsx:56` repo lint error; UI rendering of `0.500000 / NORMAL` (`B10`) & `OPERATOR` role not walked interactively in Playwright (verified via HTTP & Vitest); dashboard `confidenceScore` needs explicit non-calibrated tooltip refinement | Fix `button.jsx` lint in cleanup milestone; add uncalibrated-score explanation & clean threshold rounding display (`Phase 3C`); include `OPERATOR` + `B10` in Chromium E2E | Low–Medium | **No** *(Non-blocker for bench integration; Medium UI clarity fix required before user demos)* |
| **AI service** | **VERIFIED WITH LIMITATIONS** | Infra/API/throughput (`106.78 RPS`) sound, but sidecar embeds current destructive aggregation (`C1/C2`), missing flatline/noise gates (`B1–B6`), and uncalibrated threshold serialization mismatch (`B10`) | Isolate sensor-health layer before Model C (`Phases 3A–3B`) and align serialization threshold policy (`Phase 3C`) while keeping `v1.0.0` weights frozen | High | **Yes** *(via embedded signal-processing gate)* |
| **Model C reproducibility** | **VERIFIED** | None (`5/5` SHA-256 unchanged, `0.0` diff, `120/120` bit-identical repeats x4, `40/40` concurrent HTTP parity) | Maintain SHA-256 manifest verification and version locking across all future upgrades (`Phase 3D`) | None | **No** |
| **Model predictive validation** | **NOT VERIFIED** | `100%` of `50`-patient `Sleep_Apnea_Dataset` (`96,659` windows) consumed fitting frozen `phase7_model_c:1.0.0`; zero external held-out labelled PSG test set; severe hypoxemic flatline `88%/50%` predicts `NORMAL` | Execute patient-disjoint external PSG benchmark (`SHHS`/`MESA`/`UCDDB`) on frozen `v1.0.0` (`Phase 3D`) before any clinical claim | Critical | **Yes** *(for any diagnostic/efficacy claim; benchmark baseline needed before clinical trials)* |
| **Signal quality** | **FAILED** | Targeted Step 2G retests proved `B1–B5, B8` stuck flatlines pass as `VALID` (`88/72 -> NORMAL 0.1299`, `50/30 -> NORMAL 0.00028`) and `B6` continuous 1/f noise passes as `VALID` yielding `APNEA_EVENT` (`0.999228`) | Build dedicated Sensor Quality Engine (`Phase 3B`): stuck/flatline checks coupled with HR/context variance, high-frequency noise/slew-rate gating, drift detection | Critical | **Yes** |
| **Sensor aggregation** | **FAILED** | Targeted retests `C1`/`C2` proved row-level LWW in `build_1hz_causal_grid` lets partial `(NULL, HR)` / `(SpO2, NULL)` updates overwrite valid channel readings with `NaN`, causing `REJECT_EMPTY` | Refactor `build_1hz_causal_grid` to deterministic **channel-wise merge** preserving latest valid channel value (`Phase 3A`) | High | **Yes** |
| **Input validation** | **VERIFIED WITH LIMITATIONS** | `ON CONFLICT` dedup & HTTP validation (`400 @Max(100)`) pass, **but** Backend `[40,100]/[20,250]` vs AI `[50,100]/[30,220]` contract mismatch mislabels out-of-model values (`B9: SpO2=45%`) as `SPO2:REJECT_EMPTY`, and `signalQuality` is disabled (`null`) | Establish one canonical sensor measurement & SQI contract with explicit domain-range reason codes (`Phase 3A`) | High | **Yes** |
| **Fault recovery** | **VERIFIED** | `8A–8D` verified cleanly (`RETRY_WAIT->SUCCEEDED`, 4-attempt `10s/30s/90s` exhaustion, `409 STALE_WORKER_GENERATION` fencing, backend restart `PAUSED->RUNNING` recovery) | Add Phase 3E fault scenarios covering BLE adapter disconnects & late backfill queues once hardware gateway exists | Low | **No** |
| **Delayed data handling** | **VERIFIED WITH LIMITATIONS** | Within `clockSkew=10s`, concurrent out-of-order & delayed arrival ordering works cleanly (`C5`), **but** fixed `graceLag=3s` permanently freezes immutable `REJECT_EMPTY` windows before buffered hardware syncs >3s late | Define explicit late-arrival window finalization, configurable physical `graceLag`, and bounded backfill policy (`Phase 3A / 3E`) | High | **Yes** |
| **Security** | **VERIFIED** | Cookie auth (`HttpOnly`, `SameSite=Lax`), CSRF double-submit, `ADMIN`/`OPERATOR` RBAC, isolated `X-Ingestion-Key`, constant-time `X-Internal-*` checks, zero secrets in `dist` or QA JSON | Preserve all existing controls; add mTLS / rotating device keys & rate limits before public hardware gateway exposure (`Phase 3E`) | Low | **No** |
| **Hardware compatibility** | **NOT VERIFIED** | Zero real oximeters/PPG wearables tested; firmware moving-average smoothing, lag offsets, peripheral vasoconstriction dropouts, and BLE packet batching uncharacterized | Complete Phases 3A–3C & 3E realistic replay + paired bench capture protocol prior to hardware integration | Critical | **Yes** |
| **Clinical validation** | **NOT VERIFIED** | Probabilities uncalibrated (`ECE=8.03%`, slope `0.8594`); zero independent clinical trials, regulatory clearance, or multi-center subgroup analysis | Execute `Phase 3D` calibration research + paired PSG clinical study; retain non-diagnostic UI disclaimer strictly | Critical | **Yes** *(for any clinical / patient use)* |

---

## 2. Distinction: Hardware Bench Engineering vs. Clinical / Patient Deployment

| Target Activity | Current Eligibility | Blocking Prerequisites |
|---|---|---|
| **Stage 4 Software Development & Maintenance** | **READY** | Platform architecture, CI/CD test suites (`228` tests across Python/Java/JS), and isolated QA runners are operational |
| **Controlled Non-Clinical Hardware Bench Testing** *(synthetic replay & hardware-driver protocol bring-up using bench simulators/pulse-ox testers)* | **NOT READY YET** *(blocked by `FAILED` Sensor Aggregation, `FAILED` Signal Quality, Input-Range Inconsistency, and Fixed `3s` Window Lockout)* | Complete **Phase 3A** (canonical contract + channel-wise merge + backfill window rule), **Phase 3B** (stuck-sensor & noise quality engine), and **Phase 3E** pre-hardware replay harness |
| **Patient-Facing Monitoring / Clinical Decision Support** | **STRICTLY NOT READY / PROHIBITED** | Must additionally pass **Phase 3C** (score semantics), **Phase 3D** (external PSG validation + probability calibration), paired hardware-vs-PSG human validation, clinical risk review, and regulatory approval |
