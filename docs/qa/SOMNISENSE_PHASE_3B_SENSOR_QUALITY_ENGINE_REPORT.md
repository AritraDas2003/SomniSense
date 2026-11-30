# SOMNISENSE — Phase 3B Sensor Quality Engine Report

| Field | Value |
|---|---|
| **Document ID** | PHASE-3B-SQE-REPORT |
| **Date** | 2026-11-27 |
| **Workspace** | `C:\Users\LORD\Downloads\Minor_Project\SomniSense_Team` |
| **Frozen Model Contract** | `phase7_model_c:1.0.0` (5/5 SHA-256 digests unchanged) |
| **Quality Engine Version** | `phase3b_sqe:1.0.0` ([sensor_quality.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py)) |
| **Final Verdict** | **`PHASE 3B PASS WITH LIMITATIONS`** |

---

## 1. Executive Summary

Phase 3B implements a dedicated, strictly causal Sensor Quality Engine (`phase3b_sqe:1.0.0`) inside [sensor_quality.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/sensor_quality.py) and integrates it ahead of frozen Model C inference in [model_engine.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/model_engine.py) and [schemas.py](file:///C:/Users/LORD/Downloads/Minor_Project/SomniSense_Team/ai-service/app/schemas.py).

All documented historical defects (`B2`, `B3`, `B4`, `B5`, `B6`, `B7`, `B8`) are now detected deterministically before `predict_proba` can run, while `B1`-like resting stability and all four synthetic physiological scenarios (`normal_sleep`, `severe_osa`, `moderate_hypopnea`, `cheyne_stokes_csa`) retain Model C access.

**Verdict is `PHASE 3B PASS WITH LIMITATIONS`** because:
1. All thresholds are provisional engineering parameters validated against synthetic fixtures (`B1`–`B8`, `S2` physiology), **not** empirical false-rejection rates measured on independent labelled human PSG/hardware recordings (**empirical FRR is NOT VERIFIED**).
2. The Phase 3A.1 single-backfill fragmented-delivery limitation remains open and continues to gate physical multi-packet BLE rollout.

---

## 2. Architecture & Data Flow

```text
[1 Hz Causal Grid (360s, C1-C5 channel-wise)]
                    │
                    ▼
   ┌────────────────────────────────────┐
   │  Phase 3B Sensor Quality Engine    │
   │  (sensor_quality.py:1.0.0)         │
   │  1. Phase 3A Coverage/Domain Gate  │  ──> REJECTED / DEGRADED (no Model C)
   │  2. Noise & Motion-Artifact Check  │
   │  3. Drift & Plateau Check          │
   │  4. Joint & Single-Channel Flatline│
   └────────────────┬───────────────────┘
                    │ model_eligible == True (TRUSTWORTHY / VALID)
                    ▼
   ┌────────────────────────────────────┐
   │  Frozen Model C v1.0.0             │
   │  (16 features, 0.50 threshold)     │
   └────────────────────────────────────┘
```

- **Causal Guarantee:** `assess_window_quality` consumes only `[context_start, window_end)` (`spo2_360`, `hr_360`, `spo2_statuses_360`, `hr_statuses_360`). Zero future leakage, zero smoothing, zero synthetic forward-filling.
- **Fail-Safe Isolation:** `ModelCEngine.evaluate_window` wraps `assess_window_quality` in `try/except`; any unexpected error returns `predictionStatus="REJECTED"`, `inputQualityStatus="REJECTED"`, `errorMessage="QUALITY_ENGINE_INTERNAL_ERROR"` without invoking `predict_observation`.
- **API & Persistence Compatibility:** Maps internal statuses (`TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`) cleanly to Spring Boot's existing `inputQualityStatus` (`VALID`, `DEGRADED`, `REJECTED`) and `predictionStatus` (`COMPLETED`/`NEEDS_REVIEW` vs `REJECTED`), while exposing `EvaluateWindowResponse.sensorQuality` (`SensorQualitySummary`).

---

## 3. Quality State & Reason-Code Contract

| `overallStatus` | `modelGateStatus` | `modelEligible` | Triggering Conditions & Reason Codes |
|---|---|---|---|
| `TRUSTWORTHY` | `VALID` | `true` | Valid coverage (`>= 80%`, `longest_gap <= 5s`), valid domain bounds, no corruption/uncertainty flags |
| `DEGRADED_UNCERTAIN` | `DEGRADED` | `false` | `PARTIAL_VALID` coverage/gap (`SENSITIVITY_ONLY_*`), single-channel freeze (`SPO2_FLATLINE_SUSPECTED` / `HR_FLATLINE_SUSPECTED` + `PARTIAL_CHANNEL_FAILURE`), transient 1s spikes (`POSSIBLE_MOTION_ARTIFACT`), abrupt step shift (`SENSOR_DRIFT_SUSPECTED`) |
| `SENSOR_INTEGRITY_FAILURE` | `REJECTED` | `false` | `OUT_OF_MODEL_RANGE`, `REJECT_INVALID_VALUES`, abnormal flatline (`B2`/`B3`: `SPO2_FLATLINE_SUSPECTED`, `HR_FLATLINE_SUSPECTED`, `JOINT_SIGNAL_FREEZE`), sustained noise (`B6`: `EXCESSIVE_SIGNAL_NOISE`), drift-to-stuck (`B7`: `SENSOR_DRIFT_SUSPECTED`), or internal engine exception (`QUALITY_ENGINE_INTERNAL_ERROR`) |
| `INSUFFICIENT_EVIDENCE` | `REJECTED` | `false` | `REJECT_EMPTY`, `STALE_SENSOR_DATA`, `REJECT_GAP_DOMINATED_<N>S`, `REJECT_INSUFFICIENT_COVERAGE_<N>PCT` |

---

## 4. Performance Benchmarks & Resource Overhead

Measured via Python `3.14.10` (`N = 500` runs of `assess_window_quality` on 360s context, plus 4-thread concurrent `ThreadPoolExecutor` test):
- **Mean latency per 360s/60s evaluation:** **`2.4645 ms`**
- **P95 latency:** **`2.7917 ms`**
- **CPU time per call:** **`2.4062 ms`**
- **Peak traced Python heap (`tracemalloc`):** **`2430.28 KiB`** (`~2.37 MiB`)
- **4-thread concurrency (`40/40`):** Deterministic `True` across all parallel runs.
- **Dependencies added:** `0` (pure NumPy + Python stdlib).

---

## 5. Frozen Model C SHA-256 Verification

- `feature_schema.json`: `C4D1B2E26A15569CEF6328D8E4D06F5DC5677F0D8B74F709F30C104715D472F7`
- `inference.py`: `EEAE1F80AFF0CC477398CD7B1A3D9BE3C7E5D2B4C8EE775E1EDD284BD87928BB`
- `model_c_pipeline.joblib`: `FAEF00B08C6406BB0277C6CA05F15239ACFC8365561D9C9A07EBA3554939A6CA`
- `model_manifest.json`: `14D63230374DF51179BFD7694B70D4C9B19226311D7D57D7A2D006D9F2481418`
- `model_metadata.json`: `02304CC6C5FA958D818BF899AB067C74D01C7D1A97580C63BAF2AB669CF5A714`

---

## 6. Remaining Hardware-Readiness Blockers

1. **Fragmented Multi-Batch Late Delivery (Phase 3A.1):** Single backfill limit strands 3+ fragment bursts as `REJECTED`.
2. **Real-World Sensor & Clinical Validation:** Empirical false-rejection rate on real hardware/PSG signals is **NOT VERIFIED**; Phase 3C (score display) and Phase 3D/3E (external PSG + bench hardware validation) remain mandatory before hardware or clinical use.
