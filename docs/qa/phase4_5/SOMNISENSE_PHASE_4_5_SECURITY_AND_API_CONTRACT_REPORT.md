# SOMNISENSE Phase 4.5 — Security, API Contract & Docker Deployment Audit Report

**Audit Date:** 2026-11-30  
**Gates Covered:** Gate H (API Contracts) & Gate I (Docker Release & Security Verification)  
**Verdict:** **PASS WITH ACTION ITEM** *(unverified initial admin password rotation remains an open human action item)*

---

## 1. End-to-End API & Schema Contract Audit (Workstream H)

Audited source DTOs, Pydantic models, frontend serializers, Hibernate entities, and Flyway `V1`–`V8`:

| Contract Boundary | Inspected Schemas / Types | Findings & Precision Checks | Status |
|---|---|---|---|
| **Frontend <-> Backend REST** | `PatientDetailResponse`, `DeviceResponse`, `SessionResponse`, `PredictionResponse`, `SensorQualityInfo`, `ApiError`, [`httpClient.js`](../../../frontend/src/services/api/httpClient.js), [`monitoringData.js`](../../../frontend/src/features/monitoring/monitoringData.js) | All UUIDs, ISO-8601 UTC `Instant`s, nullable demographics, and nested `sensorQuality` (`qualityEngineVersion`, `overallStatus`, `modelEligible`, `spo2Status`, `hrStatus`, `reasonCodes`, `summary`) align cleanly. Null safety enforced (`null` -> `—`, never fabricated `0`). | **Verified** |
| **Backend <-> AI Sidecar** | `AiEvaluateWindowRequest`, `AiEvaluateWindowResponse`, `AiSensorQualitySummary` <-> [`ai-service/app/schemas.py`](../../../ai-service/app/schemas.py) | Timezone-aware UTC enforcement on `measuredAt`/`windowStart`/`windowEnd`/`contextStart`; `serialize_boundary_safe_score(..., decimals=6)` matches PostgreSQL `numeric(7,6)`; `modelEligible` matches `SensorQualityInfo.fromEntity()` (`"TRUSTWORTHY".equals(...)`); SQE `overallStatus` matches V8 `CHECK` constraint (`TRUSTWORTHY`, `DEGRADED_UNCERTAIN`, `SENSOR_INTEGRITY_FAILURE`, `INSUFFICIENT_EVIDENCE`). | **Verified** |
| **Backend <-> Simulator Worker** | `WorkerStartCommand`, `SimulationResponse`, `IngestReadingsRequest`, `IngestReadingItem` <-> [`simulator-worker/app/schemas.py`](../../../simulator-worker/app/schemas.py) | Fencing (`workerGeneration`, `simulationRunId`, `leaseDurationSeconds`), partial reading batch acceptance (`null` SpO2/HR stays `NULL`), `SpO2 numeric(5,2)`, `HR numeric(6,2)`, and Hibernate UTC `hibernate.jdbc.time_zone=UTC` all align cleanly. | **Verified** |
| **Error & Lifecycle Handling** | [`GlobalExceptionHandler.java`](../../../backend/src/main/java/com/somnisense/backend/common/exception/GlobalExceptionHandler.java), [`SessionService.java`](../../../backend/src/main/java/com/somnisense/backend/session/service/SessionService.java) | Standard `ApiError` (`code`, `message`, `fieldErrors`, `correlationId`); idempotent `start()`, strict `ACTIVE -> ENDED/CANCELLED` state machine; no stack traces exposed to clients. | **Verified** |

**Contract Defects Found:** `0` breaking or high-severity schema mismatches. *(Clarification noted: `StartSimulationRequest` supports `cadenceHz`/`playbackSpeed`/`qualityPreset`, whereas UI `SimulatorControls.jsx` exposes `scenarioId` and `seed` only — intentional simplified operator UI design.)*

---

## 2. Docker Security & Deployment Verification (Workstream I)

Inspected [`compose.yaml`](../../../compose.yaml), service Dockerfiles, `.dockerignore` files, [`frontend/nginx.conf`](../../../frontend/nginx.conf), and `scripts/docker/*`:

- **Network Exposure (`docker inspect`):**
  - `postgres`: `{"5432/tcp": null}` (internal only)
  - `backend`: `{"8080/tcp": null}` (internal only; note host port `0.0.0.0:8080` on the test workstation belonged to an unrelated pre-existing EnterpriseDB PEM `httpd.exe` PID `7432`, returning `404` on `/api/v1/health`)
  - `ai-service`: `{"8090/tcp": null}` (`127.0.0.1:8090` closed from host)
  - `simulator-worker`: `{"8095/tcp": null}` (`127.0.0.1:8095` closed from host)
  - `frontend`: `{"8080/tcp": [{"HostIp": "127.0.0.1", "HostPort": "8088"}]}` (only published endpoint)
- **Nginx Boundary:** `/internal/` returns `404` (live-tested on `/internal/ai/ready` & `/internal/sim/ready`); security headers (`nosniff`, `SAMEORIGIN`, `same-origin`, `Permissions-Policy`) active; `Set-Cookie` passed on `/api/`.
- **Least Privilege & Image Hygiene:**
  - App containers run non-root (`ai-service`: `uid=999(somnisense)`, `simulator-worker`: `uid=999(somnisense)`, `backend`: `uid=100(somnisense)`, `frontend`: `uid=101(nginx)`), with `no-new-privileges:true` and `cap_drop: [ALL]`.
  - `.dockerignore` excludes `.env*`, `.venv/`, `tests/`, `target/`, `node_modules/`, `.git/`. Container `/app` & `/usr/share/nginx/html` directory listings confirmed zero `.env`, dataset, or venv files packaged; all 5 frozen Model C artifacts present inside `/app/artifacts/model_c`.
  - `depends_on` uses `condition: service_healthy` across `postgres`, `ai-service`, `simulator-worker`, and `backend`.

---

## 3. Application Security & Open Credential Finding

- **Verified Controls:** `401` unauth guard, `403` `X-XSRF-TOKEN` enforcement, `ADMIN` vs `OPERATOR` RBAC boundaries, immediate session invalidation (`ActiveUserCheckFilter` -> `401`) upon account deactivation, zero `.env.docker` secrets in built frontend assets or network responses.
- **Open Security Action Item (Initial Admin Password Rotation):** Querying `audit_logs` in PostgreSQL (`SELECT action, count(*) FROM audit_logs GROUP BY action`) confirms `ADMIN_BOOTSTRAPPED` (`1`) with **`0` password-change or password-reset events**. Per policy, the password was not automatically altered during QA. Because the initial bootstrap admin password previously appeared in an earlier workstation execution log, the team/operator **must manually rotate the admin password** via `POST /api/v1/auth/password` using [`TEAM_SECURITY_AND_CREDENTIAL_POLICY.md`](../../team/TEAM_SECURITY_AND_CREDENTIAL_POLICY.md#4-initial-admin-password-rotation-procedure) prior to shared/academic demonstration.
