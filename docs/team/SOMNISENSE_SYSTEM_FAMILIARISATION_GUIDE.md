# SOMNISENSE — Complete System Familiarisation Guide

**Document Purpose:** Complete end-to-end onboarding reference for all five SOMNISENSE team members  
**System Status:** Provisional Release Candidate `SOMNISENSE-MCA-RC1` (Academic Research & Software Prototype — Not for Clinical Diagnosis)

---

## 1. Project Overview (Workstream C1)

- **Problem Statement:** Nocturnal obstructive and central sleep apnea cause recurrent arterial oxygen desaturation dips (`SpO2 %`) and autonomic arousal surges (`heart rate bpm`). Standard polysomnography requires dedicated sleep labs; screening prototypes must inspect physiological windows continuously while guarding against missing, frozen, or noisy wearable telemetry.
- **Academic Objective:** Design, implement, validate, and containerize an end-to-end software platform demonstrating secure health-data style ingestion, deterministic synthetic monitoring simulation, sliding-window ML inference (`Model C v1.0.0`), sensor quality gating (`SQE v1.0.1`), and multi-tab staff visualization.
- **Intended Users:** Academic supervisors, evaluation panels, and internal staff roles (`ADMIN` and `OPERATOR`) working strictly with **synthetic patient/device records**.
- **Scope & Boundaries:** Real-time clinical diagnosis, FDA/CE medical clearance, external MESA confirmatory validation (access pending), and physical wearable BLE streaming remain **outside** current submission scope.

---

## 2. System Architecture & Visual Diagrams (Workstream C2)

### Component Architecture
1. **Frontend (`frontend/`, React 19 + Vite 8 + Recharts + Nginx 1.28):** Serves static SPA bundle over `127.0.0.1:8088->8080`, proxies `/api/*` to Spring Boot preserving `Set-Cookie`/`XSRF-TOKEN`, blocks `/internal/*` with `404`, and provides light/dark theme toggle across `/login`, `/dashboard`, `/patients`, `/patients/new`, `/patients/:patientId` (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), and `/devices`.
2. **Backend (`backend/`, Spring Boot 4.2.0 / Temurin 21):** Sole owner of PostgreSQL persistence and business rules (`Auth`, `User`, `Patient`, `Device`, `Assignment`, `Session`, `Ingestion`, `SlidingWindowScheduler`, `InferenceJobService`, `PredictionService`, `SimulationLifecycleService`, `AuditService`).
3. **Database (`postgres`, PostgreSQL 19.0 Alpine):** Stores immutable `sensor_readings`, append-only `predictions`, `monitoring_sessions`, `inference_window_jobs`, `simulation_runs`, `users`, `patients`, `devices`, and `audit_logs` governed by Flyway `V1`–`V8` (`clean-disabled=true`, Hibernate `ddl-auto=validate`).
4. **AI Service (`ai-service/`, FastAPI + Python 3.14 + scikit-learn 1.9.1):** Verifies all 5 frozen Model C SHA-256 digests on boot (`/internal/ai/ready`), builds `360s` causal `1 Hz` grids, executes `SQE phase3b_sqe:1.0.1`, extracts `16` features, and evaluates eligible `60s` windows.
5. **Simulator Worker (`simulator-worker/`, FastAPI + Python 3.14 + NumPy):** Generates deterministic waveforms (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`) with generation fencing (`workerGeneration`, leases) and zero direct DB access (`databaseAccess=false`).

```mermaid
flowchart TB
    subgraph Host["Workstation Host (127.0.0.1:8088 only published)"]
        Browser["Staff Browser"]
    end
    subgraph DockerNet["Private Bridge Network: somnisense_somnisense-net"]
        FE["frontend (nginx-unprivileged:1.28-alpine :8080)"]
        BE["backend (Spring Boot 4.2.0 / Java 21 :8080)"]
        PG[("postgres (PostgreSQL 19.0 :5432)")]
        VOL[("Volume: somnisense_postgres_data -> /var/lib/postgresql")]
        AI["ai-service (FastAPI / Model C v1.0.0 + SQE v1.0.1 :8090)"]
        SIM["simulator-worker (FastAPI / Scenarios S1-S3 :8095)"]
    end
    Browser -->|"HTTP :8088 -> :8080"| FE
    FE -->|"/api/* proxy (404 on /internal/*)"| BE
    BE -->|"JDBC / Flyway V1-V8"| PG
    PG --- VOL
    BE -->|"POST /internal/ai/evaluate-window (X-Internal-API-Key)"| AI
    BE -->|"POST /internal/sim/start|pause|resume|stop (X-Internal-API-Key)"| SIM
    SIM -->|"POST /api/v1/ingestion/readings (X-API-Key)"| BE
```

```mermaid
flowchart LR
    U["1. User Auth (/login)"] --> PD["2. Patient & Device (/patients/new, /devices)"]
    PD --> SS["3. Start Session (/api/v1/sessions)"]
    SS --> SIM["4. Simulator Start (1 Hz Waveforms)"]
    SIM --> ING["5. Authenticated Ingestion (/api/v1/ingestion/readings)"]
    ING --> DB["6. Persist sensor_readings (PostgreSQL 19)"]
    DB --> SCH["7. Scheduler Claims Eligible 60s Window + 300s Context"]
    SCH --> FT["8. AI Build 1Hz Grid + 16 Predictors"]
    FT --> SQE["9. SQE v1.0.1 Assessment"]
    SQE -->|"modelEligible=true"| MC["10-11. Model C v1.0.0 Logistic Inference"]
    SQE -->|"DEGRADED / REJECTED"| GATE["10. Skip predict_proba, Return Reason Codes"]
    MC --> PER["12. Persist Immutable Prediction + SQE Metadata"]
    GATE --> PER
    PER --> UI["13. Frontend 2s Poll Renders AI Analysis & Charts"]
```

### Prediction & Backfill Window Workflow

```mermaid
flowchart TD
    T["Tick Every 2s (SlidingWindowScheduler)"] --> Q{"Active or Backfill Window Ready?"}
    Q -->|"Grace Lag & Coverage Checked"| C["Fetch 360s Context [windowEnd-360s, windowEnd)"]
    C --> AI["Call ai-service /internal/ai/evaluate-window"]
    AI -->|"HTTP 200"| SV["Persist Prediction (idempotent on session, model, start, end)"]
    AI -->|"Transient 429/500/502/503"| RT["InferenceJobService Schedules Bounded Backoff Retry"]
```

### Sensor Quality Engine (`phase3b_sqe:1.0.1`) Gating Workflow

```mermaid
flowchart TD
    IN["360s Context Readings (SpO2 & HR)"] --> G1{"Completeness, Gap <=15s & Domain Bounds [50-100], [30-220]?"}
    G1 -->|"Missing / >15s Gap / Empty"| INS["INSUFFICIENT_EVIDENCE -> REJECTED"]
    G1 -->|"Out of Model Range or Invalid"| OOR["SENSOR_INTEGRITY_FAILURE -> REJECTED"]
    G1 -->|"Single-Channel Partial"| DEG["DEGRADED_UNCERTAIN -> Gate DEGRADED"]
    G1 -->|"Channel Coverage Valid"| G2{"Noise, Drift & Joint Freeze Checks?"}
    G2 -->|"Severe Noise / Extended Freeze >=180s / Corrupted"| SIF["SENSOR_INTEGRITY_FAILURE -> REJECTED"]
    G2 -->|"Uncertain Drift or Single Freeze"| DEG2["DEGRADED_UNCERTAIN -> Gate DEGRADED"]
    G2 -->|"All Checks Passed"| OK["TRUSTWORTHY -> modelGateStatus=VALID -> Run Model C"]
```

### Monitoring Session & Simulator Lifecycle

```mermaid
stateDiagram-v2
    [*] --> NOT_MONITORING: Patient + Assigned Device
    NOT_MONITORING --> ACTIVE: POST /api/v1/sessions (V3 active uniqueness)
    ACTIVE --> ENDED: End monitoring -> Confirm End session (stops simulator, keeps data)
    ACTIVE --> CANCELLED: Cancel session -> Confirm cancel (marks CANCELLED)
    ENDED --> [*]
    CANCELLED --> [*]
```

---

## 3. End-to-End 13-Step Operational Data Flow (Workstream C3)

1. Staff user authenticates via `GET /api/v1/auth/csrf` + `POST /api/v1/auth/login` (`JSESSIONID` + `XSRF-TOKEN`).
2. `Patient` and matching `Device` are linked (`device-assignments`, enforced unique active via `V2`).
3. Monitoring session begins (`ACTIVE`, enforced unique active via `V3`).
4. Simulator engine starts with scenario `scenarioId` and seed, progressing step-by-step at `1 Hz` (`cadenceHz=1.0`).
5. Simulator posts JSON batches (`IngestReadingsRequest`) authenticated by `INGESTION_API_KEY` (`X-API-Key`).
6. `IngestionService` inserts valid readings via duplicate-safe SQL (`sensor_readings`, `BigDecimal`, missing values preserved as `NULL`).
7. `SlidingWindowScheduler` + `BackfillCoverageReadiness` detect completed `[windowStart, windowEnd)` `60s` windows (`10s` stride) with `[windowEnd-360s, windowEnd)` context.
8. AI sidecar sorts deterministically, maps to a `360s` `1 Hz` grid (`np.nan` gaps), and computes `16` features using the initial `300s` rolling baseline buffer.
9. `assess_window_quality()` runs `phase3b_sqe:1.0.1` completeness, domain-range, drift, noise, and freeze checks.
10. Only `TRUSTWORTHY` (`modelGateStatus=VALID`) windows pass the prediction gate to Model C inference.
11. `ModelCInference` applies `SimpleImputer` -> `StandardScaler` -> `LogisticRegression`, compares unrounded `float64` score against threshold `0.50`, and formats boundary-safe probability (`6` decimals).
12. Spring Boot saves immutable `Prediction` + V8 quality fields (`quality_engine_version`, `quality_overall_status`, `spo2_channel_quality`, `hr_channel_quality`, `quality_reason_codes`, `quality_summary`).
13. React `useLiveMonitoring.js` polls every `2s` (only while `ACTIVE` & visible, `180s` backfill overlap) and displays charts, review badges, and uncalibrated disclosures.

---

## 4. AI Model Specifications & Internal Benchmark Disclosure (Workstream C4)

- **Model Artifact ID:** `phase7_model_c:1.0.0` (`LogisticRegression` L2, `C=1.0`, `lbfgs`, `random_state=42`).
- **Training Cohort Provenance:** SHHS `v0.21.0` curated `1 Hz` cohort (`N = 96,659` windows across `50` patients; `49,382` positive [`51.09%`] and `47,277` negative).
- **Temporal & Feature Contract (`16` Predictors):**
  - SpO2 (`8`): `spo2_mean`, `spo2_min`, `spo2_max`, `spo2_std`, `spo2_rolling_baseline`, `spo2_max_desaturation_depth`, `spo2_time_below_90`, `spo2_time_below_95`
  - Heart Rate (`8`): `hr_mean`, `hr_min`, `hr_max`, `hr_std`, `hr_range`, `hr_slope`, `hr_sampled_rmssd`, `hr_mean_absolute_diff`
- **Internal Cross-Validation (`Gate 5` Patient-Clustered 5-Fold CV):** Pooled AUROC `0.850019` (`95% CI: [0.8032, 0.8859]`), Pooled AUPRC `0.817601` (`95% CI: [0.7337, 0.8846]`).
- **Critical Distinction:** Internal SHHS CV measures cohort-internal discrimination only. Final Model C `1.0.0` fitted on all `50` cohort patients has **uncalibrated** scores (`ECE = 8.03%`, slope `0.8594` observed in Step 2F) and **incomplete external clinical validation** (UCDDB pilot demonstrated cohort-shift sensitivity; MESA Sleep evaluation awaits data access approval).

---

## 5. Sensor Quality Engine (`SQE`) Summary (Workstream C5)

- **Active Version:** `phase3b_sqe:1.0.1` (adds extended joint freeze detection `>= 180s`); **Legacy Parity Preserved:** `phase3b_sqe:1.0.0`.
- **Overall Statuses (`V8` CHECK Constraint):** `TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`.
- **Model Gate Statuses:** `VALID`, `DEGRADED`, `REJECTED`.
- **Thresholds & Clinical Scope Notice:** Completeness (`>=80%` valid primary), gap (`<=15s`), range plausibility (`SpO2 [50, 100]%`, `HR [30, 220] bpm`), noise, drift, and flatline thresholds are **engineering safety heuristics**, not clinically validated diagnostic criteria.

---

## 6. Security, Deployment & Backup Safeguards (Workstream C6)

- **Browser Auth & CSRF:** `HttpOnly` `JSESSIONID`, `SameSite=Lax`, `X-XSRF-TOKEN`, `ADMIN` vs `OPERATOR` RBAC (`ActiveUserCheckFilter` terminates deactivated sessions cleanly with `401`).
- **Service Isolation:** Three distinct 256-bit API keys (`INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`); Nginx blocks `/internal/`; internal ports (`5432`, `8080`, `8090`, `8095`) remain unpublished on host; app containers execute non-root with `cap_drop: ALL`.
- **Persistence & Backups:** `somnisense_postgres_data` mounts `/var/lib/postgresql` (`PGDATA=/var/lib/postgresql/19/docker`); online `pg_dump -Fc` backups via [`scripts/docker/backup.ps1`](../../scripts/docker/backup.ps1) / [`backup.sh`](../../scripts/docker/backup.sh) and isolated temporary DB restores protect against accidental loss.
