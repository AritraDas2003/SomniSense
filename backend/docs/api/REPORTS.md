# SomniSense API: Session report (staff)

A complete record of one monitoring session, gathered by the server from everything stored. Use it instead of
building a report from the paginated reading and prediction lists.

**Roles:** ADMIN and OPERATOR. **Audited:** every call writes a `SESSION_REPORT_GENERATED` audit row (no report content in it).

## Endpoint

| Method | Path | Result |
|---|---|---|
| GET | `/api/v1/sessions/{id}/report` | `200` report, `404 RESOURCE_NOT_FOUND` for an unknown session, `401` without a session |

Any session status can be reported (ACTIVE, ENDED or CANCELLED). For an ACTIVE session the report is a snapshot at `generatedAt`.

## Response

```json
{
  "generatedAt": "2026-12-02T11:00:00Z",
  "disclaimer": "Model output only. This is not a diagnosis. ...",
  "session":   { "...": "same shape as GET /sessions/{id}" },
  "patient":   { "id": "…", "patientCode": "PT-ABCD1234", "fullName": "…", "alias": null, "sourceType": "SIMULATED" },
  "device":    { "id": "…", "deviceCode": "DEV-1", "deviceType": "SIMULATED", "modelName": null },
  "simulation": { "scenarioId": "severe_osa", "seed": 42, "cadenceHz": 1.00, "playbackSpeed": 1.00, "qualityPreset": null, "status": "STOPPED" },
  "readings": {
    "totalReadings": 1800, "spo2Readings": 1795, "heartRateReadings": 1800,
    "firstMeasuredAt": "…", "lastMeasuredAt": "…",
    "spo2": { "min": 88.00, "max": 99.00, "average": 95.50 },
    "heartRate": { "min": 55.00, "max": 90.00, "average": 65.00 }
  },
  "readingSeries": [
    { "minute": "2026-12-02T10:00:00Z", "readingCount": 60,
      "spo2Count": 60, "spo2Average": 96.00, "spo2Min": 94.00, "spo2Max": 98.00,
      "heartRateCount": 60, "heartRateAverage": 64.00, "heartRateMin": 60.00, "heartRateMax": 70.00 }
  ],
  "readingSeriesTruncated": false,
  "predictionSummary": {
    "totalWindows": 30,
    "byStatus": { "COMPLETED": 10, "NEEDS_REVIEW": 20 },
    "byClass": { "NORMAL": 10, "APNEA_EVENT": 20 },
    "reviewPending": 15, "reviewed": 5,
    "modelVersions": ["phase7_model_c:1.0.0"],
    "firstWindowStart": "…", "lastWindowEnd": "…"
  },
  "predictions": [ { "...": "same shape as one item of GET /sessions/{id}/predictions, oldest first" } ],
  "predictionsTruncated": false
}
```

## Rules

- **Every stored reading is counted** in `readings`. `spo2Readings` and `heartRateReadings` count only the readings that have a
  value, so `totalReadings - spo2Readings` is the number of missing SpO₂ values. Missing values are never treated as zero.
- `simulation` is `null` unless the simulator was started for the session. `spo2` and `heartRate` are `null` when no value exists.
- `readingSeries` has one entry per minute that has at least one reading, oldest first, so a minute with no entry is a gap.
  It is limited to 10,000 minutes (`readingSeriesTruncated`).
- `predictions` are all windows, oldest first, limited to 20,000 (`predictionsTruncated`).
- **Windows, not events.** Windows overlap, so `predictionSummary` counts windows only. No AHI, ODI or other clinical index is calculated.
- **No contact or medical details.** The patient block holds only code, name, alias and source type (no date of birth, contact or medical notes).
