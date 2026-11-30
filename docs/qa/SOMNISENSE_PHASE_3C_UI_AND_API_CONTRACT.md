# SOMNISENSE — Phase 3C UI and API Contract

## 1. Database Schema (`V8__phase3c_sensor_quality_metadata.sql`)

Additive nullable columns on `predictions` (historical `V1`–`V7` rows remain `NULL`; never fabricated):
- `quality_engine_version VARCHAR(40) NULL`
- `quality_overall_status VARCHAR(40) NULL` (`TRUSTWORTHY | DEGRADED_UNCERTAIN | SENSOR_INTEGRITY_FAILURE | INSUFFICIENT_EVIDENCE`)
- `spo2_channel_quality VARCHAR(30) NULL`
- `hr_channel_quality VARCHAR(30) NULL`
- `quality_reason_codes TEXT NULL` (`;`-delimited canonical codes)
- `quality_summary TEXT NULL`

---

## 2. Public REST API (`PredictionResponse`)

All existing endpoints, auth, CSRF, pagination, and `ADMIN`/`OPERATOR` RBAC remain unchanged. `PredictionResponse` adds nullable `sensorQuality`:
```json
{
  "qualityEngineVersion": "phase3b_sqe:1.0.0",
  "overallStatus": "SENSOR_INTEGRITY_FAILURE",
  "modelEligible": false,
  "spo2Status": "VALID",
  "hrStatus": "VALID",
  "reasonCodes": ["SPO2_FLATLINE_SUSPECTED", "JOINT_SIGNAL_FREEZE"],
  "summary": "Sensor-integrity failure detected: SPO2_FLATLINE_SUSPECTED;JOINT_SIGNAL_FREEZE"
}
```
Historical predictions without Phase 3B metadata return `"sensorQuality": null`.

---

## 3. Frontend Semantics (`DashboardPage`, `PatientDetailsPage`, `StatusBadge`, `predictionDisplay.js`)

- **Uncalibrated Score Notice:** `"Model score (uncalibrated). This value is not a calibrated probability of sleep apnea and is not a diagnosis."` + `"Model output only. This is not a diagnosis."`
- **Threshold-Safe Formatting (`formatConfidenceScore`):** Sub-threshold `[0.4995, 0.50)` values render at 4 decimal places (`49.9999%`), never `"50.0%"`.
- **Quality Distinction:** `StatusBadge` renders `TRUSTWORTHY` (`Trustworthy signal`), `DEGRADED_UNCERTAIN` (`Uncertain quality`), `SENSOR_INTEGRITY_FAILURE` (`Integrity failure`), and `INSUFFICIENT_EVIDENCE` (`Insufficient signal`), with readable reason descriptions via `formatQualityReasons`.
