# SOMNISENSE — PRE-HARDWARE MODEL C IMPROVEMENT ROADMAP

| Field | Value |
|---|---|
| **Document ID** | PRE-HW-MODEL-C-ROADMAP-001 |
| **Date** | 2026-11-27 |
| **Repository Baseline** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` (`stage4/continuous-monitoring-simulator` @ `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5`) |
| **Frozen Target Artifact** | `phase7_model_c:1.0.0` ([`model_c_pipeline.joblib`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/model_c_pipeline.joblib)) |
| **Governing Inputs** | [Step 2F Model C Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2F_MODEL_C_VALIDATION_REPORT.md), [Step 2G Report](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_STRESS_PERFORMANCE_VALIDATION_REPORT.md), [Step 2G Reconciliation Addendum](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/SOMNISENSE_STEP_2G_EVIDENCE_RECONCILIATION_ADDENDUM.md) |
| **Policy Constraint** | **NO CODE OR ARTIFACT EDITS NOW — ROADMAP ONLY.** `phase7_model_c:1.0.0` remains strictly frozen during software validation. |

---

## 1. Executive Summary

Steps 2F and 2G established that while SOMNISENSE's distributed runtime infrastructure (Spring Boot + PostgreSQL 19 + FastAPI AI sidecar + Python simulator + React UI) is technically stable under concurrency, soak, and fault injection, **frozen Model C (`phase7_model_c:1.0.0`) and its ingestion/signal-quality boundary have eight material pre-hardware gaps**. These gaps span sensor-integrity blinding (stuck/flatline sensors passing as `VALID`), continuous motion/ambient noise amplification (`0.9992` false positive), ingestion-vs-sidecar contract divergence, destructive row-level partial-null aggregation, probability serialization inconsistency, uncalibrated scores, and zero independent clinical generalization data. This roadmap specifies a phased, testable remediation programme to execute **before physical pulse oximetry / wearable hardware integration**.

---

## 2. Current Frozen Model C Baseline

- **Model Contract:** `phase7_model_c:1.0.0` (`LogisticRegressionPipeline`: `SimpleImputer(median)` -> `StandardScaler` -> `LogisticRegression(C=1.0, lbfgs)`).
- **Verified SHA-256 Digests:**
  - `model_c_pipeline.joblib`: `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca`
  - `feature_schema.json`: `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7`
  - `inference.py`: `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb`
  - `model_manifest.json`: `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418`
  - `model_metadata.json`: `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714`
- **Features & Training Scope:** 16 causal SpO₂/HR features over `[w_end-360s, w_end)` (`300s` causal baseline buffer + `60s` evaluation window, `10s` stride); fitted on `100%` of the 50-patient `Sleep_Apnea_Dataset` (`96,659` Formulation C windows, `51.09%` positive prevalence); threshold `0.50` evaluated on unrounded `float64` prior to `round(prob, 6)`.

---

## 3. Known Limitations Preserved from Step 2F

1. **No dedicated stuck-sensor / flatline rejection rule** in `evaluate_channel_quality` (`signal_processing.py`).
2. **Severe OOD extrapolation on static low-SpO₂ flatlines** (`88%/72 BPM -> 0.099070`, `50%/30 BPM -> 0.000006` due to opposing linear weights `spo2_mean=+1.653`, `spo2_min=-4.893`, `spo2_std=-1.851`).
3. **High sensitivity to continuous noise** (`normal_sleep` + Gaussian/1/f noise -> `APNEA_EVENT`, `0.681552`).
4. **Ingestion/AI accepted-range mismatch** (`IngestionService` accepts `[40,100]`/`[20,250]`, `signal_processing` drops `[40,50)`/`[20,30)`/`(220,250]` to `NaN`).
5. **Destructive row-level partial-null overwrites** inside shared 1s buckets.
6. **Pre-rounding threshold mismatch** (`0.4999996` serializes as `confidenceScore=0.5` with `NORMAL`).
7. **Uncalibrated scores** (`ECE = 8.03%`, slope `0.8594` on internal OOF; zero calibration wrapper in pipeline).
8. **No independent labelled PSG validation dataset** (`NOT VERIFIED`).

---

## 4. Additional Verified Findings from Step 2G & Forensic Audit

Live end-to-end PostgreSQL -> Backend Scheduler -> AI Sidecar retesting ([`retest_forensic_results.json`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/docs/qa/evidence/step2g/reconciliation/retest_forensic_results.json)) confirmed every Step 2F failure mode operates in the full production stack:

- `B1_FLAT_97_64` / `B2_FLAT_88_72` / `B3_FLAT_50_30`: Persisted in PG and evaluated by live Model C as **`VALID` -> `COMPLETED / NORMAL`** (`0.080353`, **`0.129899`**, **`0.000280`**).
- `B4_FLAT_SPO2_VAR_HR` (`std_spo2=0`) & `B5_FLAT_HR_VAR_SPO2` (`std_hr=0`): Both passed as `VALID` even though one channel was completely frozen.
- `B6_HEAVY_NOISE_1F`: Seeded 1/f noise on `97%/64 BPM` reached live Model C and scored **`NEEDS_REVIEW / APNEA_EVENT` (`0.999228`)**.
- `B7B_GRADUAL_DRIFT`: Monotonic linear sensor drift (`98%->91.5%`) scored **`APNEA_EVENT` (`0.731003`)**.
- `B9_RANGE_MISMATCH_45`: Backend `IngestionService` persisted `60/60` readings (`SpO2=45%`), while AI Sidecar rejected the entire window as `SPO2:REJECT_EMPTY`.
- `B10_FINDING5_CAND`: Live PostgreSQL stored `confidenceScore = 0.5`, `predictedClass = NORMAL`, `predictionStatus = COMPLETED`.
- `C1_NULL_SPO2_SAME_TS` & `C2_NULL_HR_SAME_TS`: Dual-stream / partial-packet updates (`120/120` persisted) yielded **`REJECT_EMPTY`** on the non-updated channel in PostgreSQL predictions (`w0`).
- **Harness Timing Sensitivity Discovery:** If predictions are persisted prematurely for empty windows (`REJECT_EMPTY`), late-arriving buffered hardware uploads (e.g., BLE reconnect sync after `> 3s` `graceLag`) are permanently blocked by immutable `(session_id, model_version, window_start, window_end)` window records.

---

## 5. Proposed Pre-Hardware Sensor-Health Layer

### 5.1 Architectural Separation Principle

Introduce a dedicated **Sensor-Health & Aggregation Pre-Processor (`sensor_health` module)** cleanly decoupled from `model_c_pipeline.joblib` weights, exposing diagnostic telemetry (`STUCK_SPO2`, `STUCK_HR`, `HIGH_HF_NOISE`, `UNPHYS_SLEW_RATE`, `OUT_OF_MODEL_RANGE`, `LATE_BACKFILL`) before feature extraction while preserving backwards-compatible API statuses (`VALID`, `DEGRADED`, `REJECTED`).

---

## 6. Improvement Specifications (Covering All Required Domains)

### 6.1 Flatline and Stuck-Sensor Detection
- **Observed Problem:** Constant non-varying values (`std == 0`, zero consecutive differences over 60s) pass quality checks as `VALID`, allowing stuck oximeters or `88%`/`50%` constant readings to produce misleading `NORMAL` outputs.
- **Evidence:** Step 2F `constant_flatline_low_spo2` (`0.099070`); Step 2G Retest `B1` (`0.080353`), `B2` (`0.129899`), `B3` (`0.000280`), `B4`/`B5` (single-channel freeze), `B8` `w0` (`0.060216`).
- **Proposed Change:** Add per-channel stall checks in the pre-inference quality gate: flag channel quality as `REJECTED` (e.g., `REJECT_STUCK_CHANNEL` or `DEGRADED` depending on severity) when `valid_samples >= 30` AND (`range == 0.0` AND `abs(diff) == 0` for `>= 45s` consecutive seconds on HR — accounting for quantized integer SpO₂ which can legitimately remain `97%` for 30–60s during stable sleep!). For integer-quantized SpO₂, require both long flatline (`>= 120s`–`180s` across causal context) OR co-occurring stuck HR (`>= 45s` zero change, since sinus beat-to-beat HR is non-constant in live physiology) OR constant SpO₂ `< 92%` for `>= 60s` with `std == 0`.
- **Expected Benefit:** Prevents frozen BLE firmware/probe-off artifacts and sustained static hypoxemia from being misclassified as `NORMAL`.
- **Risk of False Rejection or Information Loss:** Quantized 1%-step consumer pulse oximeters *can* sit at `SpO2=97%` or `98%` continuously for 60 seconds during calm NREM sleep! Rejecting *any* 60s zero-variance SpO₂ in isolation would cause unacceptable false rejections on real hardware. Coupling SpO₂ stall checks with `>= 180s` context variance or HR co-variance mitigates this.
- **Test Strategy:** Replay Step 2G `B1–B5` + `B8` plus 50 real-patient NREM stable epochs from historical PSG (`SomniSense/Sleep_Apnea_Dataset` / held-out hardware captures) to measure false-rejection rate (`FRR`) on calm `SpO2=97%` segments.
- **Acceptance Criteria:** `100%` of stuck-HR (`>= 45s` constant) and severe static low-SpO₂ (`<= 90%`, `std=0`) cases flagged; `< 1%` false rejection on real-patient calm NREM sleep segments where HR remains physiological (`hr_std > 0.5`).
- **Scope:** **Separate acquisition/quality layer** (`signal_processing.py` / `sensor_health`); Model C untouched.

### 6.2 Noise, Motion Artifact, and Drift Handling
- **Observed Problem:** High-frequency stochastic/pink noise (`B6_HEAVY_NOISE_1F`) and unphysiological beat-to-beat jumps inflate `hr_std`, `hr_range`, `spo2_std`, and `spo2_time_below_95`, pushing `normal_sleep` to `0.999228` `APNEA_EVENT`. Continuous sensor drift (`B7B`) yields `0.731003`.
- **Evidence:** Step 2F `gaussian_and_pink_stress` (`0.681552`); Step 2G Retest `B6_HEAVY_NOISE_1F` (`0.999228`), `B7B_GRADUAL_DRIFT` (`0.731003`).
- **Proposed Change:** Introduce physiological slew-rate (`|dSpO2/dt| > 4%/s` sustained or isolated impossible jumps, `|dHR/dt| > 25 BPM/s`), excessive RMSSD / spike density artifact masking (`PARTIAL_VALID -> DEGRADED`), and `signalQuality` field utilization (once hardware firmware populates Perfusion Index / SQI). Apply causal spike masking before `StreamingRollingBaseline` so outlier dips do not corrupt baseline percentile buffers.
- **Expected Benefit:** Suppresses false-positive `APNEA_EVENT` alarms during movement/arousal/loose-sensor noise.
- **Risk of False Rejection or Information Loss:** Over-aggressive smoothing or slew-rate clipping could blunt legitimate steep post-apnea resaturation slopes or tachycardia surges during respiratory arousals.
- **Test Strategy:** Evaluate ROC/sensitivity preservation against true apnea events with steep desaturation/arousal transients alongside synthetic motion-artifact overlays (`SNR = 5–20 dB`).
- **Acceptance Criteria:** Heavy 1/f noise case `B6` blocked as `DEGRADED`/`REJECTED` (`0` false `APNEA_EVENT` alerts) while retaining `>= 98%` classification agreement on clean `severe_osa` windows.
- **Scope:** **Separate acquisition/quality layer** (with optional shadow comparison if smoothing modifies Model C feature distributions, requiring version bump if features shift).

### 6.3 Canonical Sensor Measurement Contract
- **Observed Problem:** Spring Boot [`IngestionService.java`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/java/com/somnisense/backend/ingestion/service/IngestionService.java#L70-L73) accepts `SpO2 in [40, 100]` and `HR in [20, 250]`, whereas AI [`signal_processing.py`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/signal_processing.py#L33-L36) coerces `SpO2 in [40, 50)`, `HR in [20, 30)`, and `HR in (220, 250]` to `NaN` (`REJECT_EMPTY` on `B9_RANGE_MISMATCH_45`). Furthermore, `signalQuality` is locked to `null`.
- **Evidence:** Step 2G Retest `B9_RANGE_MISMATCH_45` (`60/60` ingested by Backend -> `SPO2:REJECT_EMPTY` in AI/DB); `IngestionService.java:70-73` vs `signal_processing.py:33-36`.
- **Proposed Change:** Publish a single shared canonical measurement contract (`docs/api/SENSOR_CONTRACT.md` + versioned JSON schema): keep DB storage permissive (`[40, 100]`/`[20, 250]`) OR reject with explicit domain codes (`MODEL_C_DOMAIN_BELOW_50` instead of confusing `REJECT_EMPTY`), distinguish "missing reading" from "sensor-out-of-model-operating-range", and define an optional hardware SQI schema (`sqi: 0..100` / boolean probe-off flag) before hardware drivers emit telemetry.
- **Expected Benefit:** Eliminates silent discrepancy where operators see `60` ingested readings in DB/charts while Model C reports `REJECT_EMPTY`.
- **Risk of False Rejection or Information Loss:** Tightening ingestion bounds to `[50, 100]`/`[30, 220]` risks losing rare genuine clinical bradycardia `< 30 BPM` or extreme desaturation `< 50%` from raw sensor logs if clinical display still needs raw telemetry. Keeping DB permissive `[40, 100]` while renaming AI rejection codes avoids raw data loss.
- **Test Strategy:** Contract tests across `IngestionService`, `AiSidecarClient`, `signal_processing.py`, and UI badges verifying distinct rendering for `EMPTY` vs `OUT_OF_MODEL_DOMAIN`.
- **Acceptance Criteria:** `B9_RANGE_MISMATCH_45` surfaces explicit domain-range reason code (`OUT_OF_MODEL_RANGE`) rather than `REJECT_EMPTY`; zero schema drift across services.
- **Scope:** **Backend + AI acquisition/quality layer** (does not alter Model C weights).

### 6.4 Channel-Wise Timestamp Aggregation & Late-Data Policy
- **Observed Problem:** Two defects:
  1. `build_1hz_causal_grid` applies **row-level** last-write-wins: a packet containing `(spo2=None, hr=70.0)` overwrites an earlier `(spo2=96.5, hr=68.0)` in the same 1s bucket, wiping `SpO2` to `NaN`.
  2. BLE wearables frequently flush buffered readings `10s–120s` after disconnect; current `SlidingWindowScheduler` writes `REJECT_EMPTY` after `graceLag=3s` and never revisits windows on late arrival.
- **Evidence:** Step 2G Retest `C1_NULL_SPO2_SAME_TS` (`SPO2:REJECT_EMPTY`), `C2_NULL_HR_SAME_TS` (`HR:REJECT_EMPTY`), `C5_CONCURRENT_DELAYED`, and Step 2G original `phys_60s_cases` late-upload behavior.
- **Proposed Change:**
  1. Refactor 1 Hz bucketing from row-level LWW to **channel-wise merge**: for each sorted row `(measured_at, received_at, id)`, update `spo2_arr[b]` *only if* `s_val is not None`, and update `hr_arr[b]` *only if* `h_val is not None`! Preserve explicit null overwrite ONLY if hardware emits an explicit `INVALID_CHANNEL` marker.
  2. Design an explicit late-backfill re-evaluation policy (or configurable `graceLag` per `SourceType` — e.g., `3s` for `SIMULATED`, `15s`–`30s` or backfill trigger for `PHYSICAL` BLE devices).
- **Expected Benefit:** Supports asymmetric sensor streams (separate HR PPG packet & SpO₂ packet at 1 Hz) without discarding valid channels, and handles transient wearable BLE buffering cleanly.
- **Risk of False Rejection or Information Loss:** Channel-wise merging can combine an `SpO2` sample at `t+0.1s` with an `HR` sample at `t+0.8s` within the same 1s bucket — acceptable since Model C extracts 60s aggregate statistics, not sub-second pulse transit time, though sub-second skew `<= 1s` must be documented.
- **Test Strategy:** Re-run Step 2G Issue C (`C1–C5`) + mixed asymmetric arrival streams and verify non-null channel preservation.
- **Acceptance Criteria:** `C1_NULL_SPO2_SAME_TS` yields `spo2=96.5, hr=70.0, VALID`; `C2_NULL_HR_SAME_TS` yields `spo2=95.5, hr=68.0, VALID`; `C3/C4/C5` ordering invariants preserved.
- **Scope:** **Separate acquisition/quality layer** (`signal_processing.py` & `AiSchedulerProperties`).

### 6.5 Probability / Classification Serialization Consistency
- **Observed Problem:** [`ModelCInference.predict_observation`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/artifacts/model_c/inference.py#L223-L225) evaluates `binary_pred = int(positive_prob >= 0.50)` on unrounded `float64`, whereas [`ModelCEngine`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/model_engine.py#L152) rounds `confidenceScore = round(prob, 6)`. Thus `0.4999997` persists in PostgreSQL as `confidenceScore = 0.5` with `predictedClass = "NORMAL"` and `predictionStatus = "COMPLETED"`, appearing paradoxical (`50.0% -> NORMAL`) in the UI.
- **Evidence:** Step 2F Finding 5 (`0.4999996 -> 0.5 / NORMAL`); Step 2G Retest `B10_FINDING5_CAND` (persisted in PG `predictions` as `confidenceScore=0.5`, `predictedClass=NORMAL`, `predictionStatus=COMPLETED`).
- **Proposed Change:** Keep threshold comparison exact on serialized or higher-precision probability (e.g., either store `float64` / evaluate `>= 0.50` *after* consistent 6-decimal quantization at the API contract boundary OR expose unrounded score + UI threshold-distance tooltip / `< 50.0%` formatting when `predictedClass == NORMAL`). Coordinate contract update with `PredictionService.java` (`BigDecimal.setScale(6, RoundingMode.HALF_UP)`).
- **Expected Benefit:** Eliminates UI/auditor confusion when inspecting boundary predictions.
- **Risk of False Rejection or Information Loss:** Quantizing probability before thresholding shifts a negligible slice of mass `[0.4999995, 0.5000000)` (`~5e-7` width) from `NORMAL` to `APNEA_EVENT`. Keeping `6`-dp rounding cleanly documented or displaying `49.9999%` avoids flipping classes on frozen weights.
- **Test Strategy:** Boundary regression tests across `[0.4999990 .. 0.5000010]` spanning Python engine, Java `PredictionService`, PostgreSQL `numeric(7,6)`, and React percentage display.
- **Acceptance Criteria:** `100%` of boundary scores agree strictly with serialized display (`displayed >= 50.0000%` <-> `APNEA_EVENT`).
- **Scope:** **API/serialization wrapper** (can leave frozen `model_c_pipeline.joblib` untouched if handled at formatting/wrapper boundary, or align inside v2 model wrapper).

### 6.6 Probability Calibration Research
- **Observed Problem:** `model_c_pipeline.joblib` emits raw logistic regression sigmoid scores calibrated on a `51.09%`-prevalence retrospective cohort with no post-hoc calibration. Historical internal 5-fold OOF showed `ECE = 8.03%`, slope `0.8594`, intercept `-0.0340`, with up to `+18.5%` underprediction in bins `0.5–0.8` and `-11.3%` overconfidence in `0.9–1.0`.
- **Evidence:** Step 2F Calibration Analysis (`Section 15` & `model_validation_summary.json`).
- **Proposed Change:** Research post-hoc calibration wrappers (**Platt / Temperature Scaling** vs **Isotonic Regression**) fitted strictly on held-out patient-disjoint calibration folds (and adjusted to realistic target-population/ambulatory apnea prevalence priors), alongside reliability diagrams and Brier/ECE gates. Continue UI disclaimers until clinical validation completes.
- **Expected Benefit:** Makes risk scores interpretable and well-behaved across operating thresholds.
- **Risk of False Rejection or Information Loss:** Fitting calibrators in-sample or on unrepresentative simulated prevalence distorts probabilities worse than raw logits. Isotonic calibration can overfit small calibration sets (`N < 1,000` patients).
- **Test Strategy:** Nested patient-disjoint cross-validation comparing ECE, MCE, Brier score, and net reclassification across target clinical cohorts.
- **Acceptance Criteria:** `ECE <= 3%` (`0.03`), calibration slope within `[0.90, 1.10]`, and intercept within `[-0.05, +0.05]` on held-out unseen validation cohort.
- **Scope:** **Affects Model C artifact** (new `model_version` e.g. `model_c_calibrated:2.0.0`).

### 6.7 Independent PSG Validation Data Strategy & External Hardware Generalization
- **Observed Problem:** **100%** of the `50`-patient `Sleep_Apnea_Dataset` (`96,659` windows) was used to fit `model_c_pipeline.joblib`, leaving **zero independent held-out labelled data**. Furthermore, PSG transmittance fingertip oximeters differ markedly from reflective wrist/ring/wearable PPG sensors in sampling jitter, motion artifact spectrum, skin-tone/perfusion dropoff, and firmware smoothing windows.
- **Evidence:** Step 2F Inventory (`Section 16–17`, `NOT VERIFIED`).
- **Proposed Change:**
  1. Acquire and standardize external open-access PSG/SpO₂ cohorts (**SHHS**, **MESA Sleep**, **UCDDB / Apnea-ECG SpO₂ subset**) strictly untouched during any prior SomniSense development for frozen-model retrospective external benchmarking (AUROC, AUPRC, Sens/Spec, calibration, subgroup stability across age/sex/BMI/baseline hypoxemia).
  2. Plan an IRB/ethics-approved synchronized physical-hardware pilot: simultaneous commercial PSG + target hardware pulse oximeter/wearable (`>= 30–50` nights across normal, mild, moderate, severe OSA) to measure SpO₂/HR bias, lag (`latency offset` between finger/wrist and central PSG), dropout rates, and domain-shift retraining (`Model v2`).
- **Expected Benefit:** Establishes genuine external clinical validity and quantifies hardware domain shift prior to clinical/human deployment.
- **Risk of False Rejection or Information Loss:** Domain mismatch (e.g., wearable internal 4–8s averaging filter attenuating `spo2_min` and `spo2_std`!) can collapse Model C's sensitivity because `spo2_min` (`coef=-4.89`) and `spo2_std` (`coef=-1.85`) carry the largest standardized weights!
- **Test Strategy:** Quantify feature distribution shift (PSI / KS test on all 16 predictors) between hardware PPG vs clinical PSG; evaluate lag compensation `[0s..30s]` if wearable averaging delays desaturation nadir.
- **Acceptance Criteria:** Complete retrospective external evaluation report on independent PSG cohort (`>= 100` subjects) + paired hardware-vs-PSG lag/bias characterization before enabling non-experimental hardware predictions.
- **Scope:** Evaluation first (**Model C frozen**); hardware domain adaptation requires **Model v2** retraining.

### 6.8 Model Versioning & Side-by-Side Shadow Deployment Strategy
- **Observed Problem:** `somnisense.ai.model-version` is currently a single global string (`phase7_model_c:1.0.0`), with `EXPECTED_MODEL_SHA256` hardcoded in AI `config.py`. Deploying an improved Model v2 needs zero-downtime comparison without breaking existing prediction uniqueness or auditability.
- **Evidence:** [`V5__predictions_indexes_and_simulator_runs.sql`](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/backend/src/main/resources/db/migration/V5__predictions_indexes_and_simulator_runs.sql) & `PredictionRepository.java` (note: unique index `ux_predictions_session_model_window` already keys on `(session_id, model_version, window_start, window_end)`!).
- **Proposed Change:** Leverage the existing `model_version` column & unique constraint to support multi-version artifact manifests and shadow evaluation (running candidate `v2` alongside frozen `phase7_model_c:1.0.0` in non-blocking shadow mode before promoting active routing in config).
- **Expected Benefit:** Enables A/B regression checking on live hardware streams without losing deterministic `1.0.0` reproducibility.
- **Risk of False Rejection or Information Loss:** Running heavy v2 ensembles concurrently increases AI worker latency/RAM if not bounded within the existing `4`-worker / `5s` timeout budget.
- **Test Strategy:** Run concurrency + 15-min soak benchmark with dual model manifests verifying `< 50ms` P95 AI latency and clean DB segregation by `model_version`.
- **Acceptance Criteria:** Both versions coexist cleanly under `ux_predictions_session_model_window` with deterministic SHA-256 verification per version.
- **Scope:** Model Registry / AI infrastructure + Backend config.

---

## 7. Consolidated Task Matrix, Risks, and Implementation Order

| Order | Engineering Task | Layer Impacted | Depends On | Primary Risk | Key Acceptance Criterion |
|---:|---|---|---|---|---|
| **1** | Unify canonical sensor contract & distinct domain-range error codes | Backend + AI Quality Gate | None | Losing out-of-range raw telemetry if DB rejects | `B9` distinguishes `OUT_OF_MODEL_RANGE` vs `EMPTY`; DB keeps raw row |
| **2** | Implement channel-wise 1 Hz causal grid merge (fix C1/C2 null-clobbering) | AI Signal Processing | Task 1 | Pairing slightly skew timestamps inside same 1s bucket | `C1`/`C2` preserve valid channel (`0` wiped channels) |
| **3** | Implement stuck/flatline & high-frequency artifact/slew detector | AI Sensor-Health Layer | Task 2 | False rejection of calm integer-quantized `97%` NREM | `100%` `B1–B3` caught or flagged; `< 1%` FRR on calm PSG epochs |
| **4** | Resolve probability display / rounding-threshold edge consistency | AI Wrapper / UI Display | None | Shifting `5e-7` boundary mass if pre-rounding threshold changed | `0` instances of `50.0% + NORMAL` paradox in UI |
| **5** | Configurable hardware `graceLag` / late-arrival backfill window policy | Backend Scheduler Config | Task 2 | Delayed evaluations holding dashboard "Latest" transiently | Buffered 15s–30s BLE bursts evaluate cleanly without `REJECT_EMPTY` |
| **6** | External held-out PSG validation (`SHHS`/`MESA`/`UCDDB`) on frozen Model C | Evaluation Only (Frozen) | Ethics / Data Access | Label/formulation harmonization mismatch (`>=10s` overlap) | Documented external patient-disjoint AUROC/AUPRC/ECE baseline |
| **7** | Multi-version model registry & shadow evaluation harness | AI Sidecar + Backend | Task 6 | Increased AI CPU/RAM under concurrency | Dual-model soak passes `< 50ms` AI P95, `0` schema collisions |
| **8** | Paired hardware PPG-vs-PSG pilot & Model v2 training + calibration | Model v2 Retraining | Tasks 3, 6, 7 | Hardware smoothing attenuating `spo2_min`/`std` features | `ECE <= 3%`, validated clinical sensitivity/specificity on hardware |

> **Critical Pre-Hardware Gate:** No physical wearable or pulse-oximeter hardware stream should be connected for clinical or semi-clinical evaluation until **Tasks 1–6** are implemented and verified, and **Task 8** calibration/paired validation is completed for diagnostic/risk claims.
