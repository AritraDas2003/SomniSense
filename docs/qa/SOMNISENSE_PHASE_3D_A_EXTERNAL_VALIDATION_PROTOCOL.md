# SOMNISENSE — Phase 3D-A Locked External Validation & Phase 3B Quality Evaluation Protocol

| Field | Value |
|---|---|
| **Document ID** | PHASE-3D-A-EXTERNAL-VALIDATION-PROTOCOL |
| **Date** | 2026-11-28 |
| **Frozen Model Target** | `phase7_model_c:1.0.0` (16 features, threshold `0.50`, unchanged) |
| **Quality Engine Audited** | `phase3b_sqe:1.0.0` ([sensor_quality.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py), unchanged) |
| **Policy Constraint** | **Pre-registered protocol only.** Zero threshold tuning, zero calibrator fitting, and zero model weight changes in Phase 3D-A. |

---

## 1. Temporal Alignment & Causal Preprocessing Specification

Every external PSG recording must obey strict causality (`t_avail = w_end`, zero future sample lookahead):

1. **EDF Start-Time & Overnight Rollover:**
   - Parse EDF header `startdate`/`starttime` (`DD.MM.YY`, `HH.MM.SS`) plus recording duration `n_records * record_duration`.
   - When event timestamps are wall-clock `HH:MM:SS` (e.g., UCDDB `*_respevt.txt`), compute `rel_sec = event_clock_sec - start_sec`; if `rel_sec < -1800 s`, add `+86400 s` midnight rollover. Cross-validate event clock alignment by verifying `SpO2` local nadirs against annotated `Low`/`%Drop` markers (verified across UCDDB `3,428/3,428` rows with `0` out-of-bounds timestamps).
   - For XML annotation files (SHHS/MESA), parse `<EventConcept>`, `<Start>` (offset in seconds from EDF start), and `<Duration>`, verifying zero offset drift relative to `SpO2` desaturation transients.
2. **Sampling Rate & Anti-Aliased Downsampling (`> 1 Hz -> 1 Hz`):**
   - **Native `1 Hz` signals (SHHS/MESA `SaO2/SpO2` and `H.R./PR/HR`):** Map directly to integer 1-second buckets `[0, N)` without interpolation across missing intervals.
   - **High-rate `8 Hz` PSG channels (UCDDB Exploratory Adaptation Only):** Never apply causal IIR smoothing that smears short desaturations or future-peeking zero-phase (`filtfilt`) filters across `[w_end, ...)`. Compute each integer 1-second bucket `[t, t+1)` strictly using the **`8` causal samples inside `[t, t+1)`**:
     - Primary exploratory candidate: exact non-artifact block mean within `[t, t+1)` (after masking probe-off `<= 0` or out-of-physical-storage outliers, plus explicit logging of any EDF quantization values in `(100.0, 100.1]` before `[40, 100]` / `[50, 100]` clamping sensitivity).
     - Sensitivity check: instantaneous first-sample decimation (`idx % 8 == 0`) to quantify whether step decimation preserves `spo2_min` / `hr_sampled_rmssd` better than block averaging.
   - **Exploratory Raw-ECG R-R Comparison (UCDDB Only — Non-Strict Sensitivity):** Compare native `Pulse` vs `128 Hz ECG` QRS-derived 1 Hz HR strictly as a *secondary domain-shift experiment*, never presented as strict frozen Model C v1.0.0 validation.
3. **Sliding-Window Construction:**
   - Generate `[T, T+60)` windows with `10.0 s` stride (`W=60.0 s`, `S=10.0 s`), providing causal `[T-300, T+60)` context (`360 s`) to `ModelCEngine` / `signal_processing.py` identically to production.
   - Missing intervals remain `np.nan`; never forward-fill or impute across missing seconds prior to Phase 3B / Model C `SimpleImputer`.

---

## 2. Patient-Disjoint Cohort & Partitioning Rules

1. **Unit of Independence:** The **participant** (`patient_id` / `nsrrid`), NEVER the 60s sliding window (consecutive windows overlap `83.33%` and share `300s` rolling baselines).
2. **Zero Leakage Partitioning:**
   - Frozen `phase7_model_c:1.0.0` is evaluated **without modification, re-tuning, or threshold selection** on the external cohort.
   - All windows of a participant remain in one cohort evaluation group.
   - For **SHHS**, group strictly on parent subject ID (`nsrrid`) so SHHS-1 and SHHS-2 visits for the same participant are never treated as independent observations or split across calibration dev/test partitions in Phase 3D-B+.
3. **Cohort Separation:** Report **UCDDB (`N=25`, Exploratory)**, **MESA (`N=2,056`, Confirmatory Cohort #1)**, and **SHHS-1 / SHHS-2 (Confirmatory Cohort #2)** separately — never pool exploratory UCDDB into NSRR confirmatory estimates.
4. **Protected Mapping & Blinding:** Store de-identified participant IDs, inclusion/exclusion audit logs, and test-partition labels isolated from any Phase 3D-B recalibration/model-development splits. Document minimum positive/negative patient cluster counts before reporting any stratified metric (abort stratified AUC calculation cleanly if `< 2` positive or `< 2` negative patients exist in a subgroup).

---

## 3. Locked Statistical Evaluation Protocol (Model C v1.0.0)

### 3.1 Required Sample & Attrition Counts

For every cohort and subgroup, report before any metric:
1. Total enrolled participants & total PSG recordings.
2. Positive participants (exhibiting `>= 1` Formulation C positive window) & negative/AHI-band participants (`<5`, `5–15`, `15–30`, `>=30`).
3. Total `60s/10s` candidate windows -> excluded counts by reason (`CONFIRMED_WAKE`, `MIXED_SLEEP_WAKE`, `UNKNOWN_SLEEP_STAGE`, `AMBIGUOUS_OVERLAP`) -> Form C eligible sleep windows.
4. Phase 3B disposition on Form C eligible windows: **`VALID` (accepted by Model C)** vs **`DEGRADED`** vs **`REJECTED`** (broken down by reason code).

### 3.2 Discrimination, Operating-Point & Calibration Metrics

Computed strictly on **Model C raw output score** `p_hat = pipeline.predict_proba(X)[:, 1]` with fixed cutoff **`0.50`**:
- **Discrimination:** `AUROC`, `AUPRC` *(evaluated both on raw prevalence and annotated prevalence-adjusted comparison note)*.
- **Binary Operating Metrics (`@ threshold = 0.50`):** `Sensitivity` (Recall), `Specificity`, `Precision` (PPV), `NPV`, `F1-score`, `Balanced Accuracy`, `Accuracy` (never Accuracy in isolation).
- **Calibration Metrics (Uncalibrated Baseline Assessment — No Fit in Phase 3D-A):**
  - `Brier Score`
  - `Log Loss` (Binary Cross-Entropy)
  - `10-bin Expected Calibration Error (ECE)` (both uniform bins `[0.0, 0.1, ..., 1.0]` matching Step 2F internal `ECE=8.03%`, plus quantile bins as sensitivity check)
  - Logistic Calibration **Slope** & **Intercept** via recalibration logit model $\text{logit}(y) \sim \alpha + \beta \cdot \text{logit}(\hat{p})$ (evaluated purely descriptively; **NOT applied to production scores**).
- **Confidence Intervals:** **Nonparametric Patient-Cluster Bootstrap (`B = 2,000` replicates, fixed seed)** resampling *entire participant clusters* with replacement (`2.5th–97.5th` percentile CIs). Report both **Pooled Window-Level** metrics (weighted by valid windows per patient, with cluster-bootstrapped CIs) and **Per-Subject Macro Summary** (`median`, `IQR`, `min`, `max` across subjects with positive+negative windows).
- **Required Subgroups:** Cohort-overall, AHI severity (`<5`, `5–15`, `15–30`, `>=30`), sex, age bands, sleep stage (`NREM` vs `REM`), event type sensitivity (`Obstructive` vs `All A+H`), and quality tier.

---

## 4. Phase 3B Sensor Quality Engine External False-Rejection Evaluation Plan

Because [sensor_quality.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py) (`phase3b_sqe:1.0.0`) thresholds (`45s/30s` flatline, `MAD(|ΔSpO2|) >= 0.65`, `MAD(|ΔHR|) >= 3.5`, `3%` jump/drift bounds) were set synthetically, Phase 3D-B must run an **isolated SQE Audit** (without modifying Phase 3B thresholds!) measuring:

1. **Aggregate Window Gating Rates:** Accepted (`TRUSTWORTHY`), `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, and `INSUFFICIENT_EVIDENCE` fractions across full-sleep nights and across `WAKE`/`MIXED` epochs.
2. **Reason-Code Attribution Table:** Exact breakdown across `SPO2_FLATLINE_SUSPECTED`, `HR_FLATLINE_SUSPECTED`, `JOINT_SIGNAL_FREEZE`, `PARTIAL_CHANNEL_FAILURE`, `EXCESSIVE_SIGNAL_NOISE`, `POSSIBLE_MOTION_ARTIFACT`, `SENSOR_DRIFT_SUSPECTED`, `OUT_OF_MODEL_RANGE`, `REJECT_EMPTY`, and `GAP_DOMINATED`.
3. **Calm-Physiology False-Rejection Audit (Critical Risk from Step 2G):**
   - Measure Phase 3B rejection rates on **verified stable NREM segments** (`spo2 >= 93%`, zero annotated events, clean `OxStatus == 0` in MESA / Stage 3–4 deep sleep in UCDDB) as a function of SpO2 integer vs continuous resolution and HR variability (`hr_std`).
   - Identify whether quiet sleeping patients trigger false `SPO2_FLATLINE_SUSPECTED` / `JOINT_SIGNAL_FREEZE` or whether normal sinus arrhythmia/pulse-smoothing crosses `hr_flatline_min_run_seconds=30s`.
4. **Event-Window Safety Audit:**
   - Measure what percentage of **true `Formulation C Positive` apnea/hypopnea windows** are rejected or marked `DEGRADED` by Phase 3B (`Event-Window Rejection Rate`) due to steep desaturation slew spikes (`POSSIBLE_MOTION_ARTIFACT`), tachycardia jumps (`EXCESSIVE_SIGNAL_NOISE`), or sustained severe desaturations (`SENSOR_DRIFT_SUSPECTED`).
5. **Diagnostic Separation Rule:** Cross-tabulate Phase 3B flags against MESA `OxStatus` (`VALID` vs `BAD/DROP`), EDF zero/probe-off dropouts, annotated events, and manual spot-check inspection rather than assuming PSG artifact flags equal wearable PPG failure ground truth.
