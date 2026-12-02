# Frontend/backend data mapping

This mapping is maintained section by section and records the implemented device, patient, assignment, session, monitoring, and simulator workflows.

## Device registration

Endpoint: `POST /api/v1/devices`  
Request DTO: `RegisterDeviceRequest`  
Roles: `ADMIN`, `OPERATOR`

| UI label | JSON property | Type / values | Required | Constraints and behavior | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Device type | `deviceType` | Enum: `PHYSICAL`, `SIMULATED` | Yes | Immutable after registration. `SIMULATED` starts `ENROLLED`; `PHYSICAL` starts `PENDING`. | Implemented | `RegisterDeviceRequest`, `DeviceService`, `DeviceManagementTest` |
| Device code | `deviceCode` | String | No | Optional; 3–50 letters, digits, `-` or `_`, surrounding whitespace accepted and trimmed; stored uppercase. Omission requests a generated code. | Implemented | `RegisterDeviceRequest`, `DeviceCodeGenerator`, `DeviceManagementTest` |
| Model name | `modelName` | String | No | Maximum 100 characters. | Implemented | `RegisterDeviceRequest` |
| Serial number | `serialNumber` | String | No | Maximum 100 characters. | Implemented | `RegisterDeviceRequest` |

Example request:

```json
{
  "deviceType": "PHYSICAL",
  "modelName": "Contec CMS50D",
  "serialNumber": "SN-1"
}
```

The success view displays the returned device code, device type, and enrollment status. It offers inventory and device-details routes, plus assignment when the device is active and enrolled. A pending physical device links to its details so staff can complete enrollment first. Registration does not start the simulator. No device secret, credential, or token is accepted or displayed.

## Device metadata editing

Endpoint: `PUT /api/v1/devices/{id}`  
Request DTO: `UpdateDeviceRequest`  
Roles: `ADMIN`, `OPERATOR`

| UI label | JSON property | Type / values | Required | Constraints and behavior | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Model name | `modelName` | String or null | No | Maximum 100 characters; PUT replaces the value, and blank or omitted values clear it. | Implemented | `UpdateDeviceRequest`, `DeviceService`, `DeviceManagementTest` |
| Serial number | `serialNumber` | String or null | No | Maximum 100 characters; PUT replaces the value, and blank or omitted values clear it. | Implemented | `UpdateDeviceRequest`, `DeviceService`, `DeviceManagementTest` |

`deviceCode`, `deviceType`, connectivity, `lastSeenAt`, and identifiers are not editable.

## Enrollment

Endpoint: `PATCH /api/v1/devices/{id}/enrollment`  
Request DTO: `ChangeEnrollmentRequest`  
Roles: `ADMIN`, `OPERATOR`

| UI label | JSON property | Type / values | Required | Constraints and behavior | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Enrollment status | `enrollmentStatus` | Enum: `PENDING`, `ENROLLED`, `SETUP_REQUIRED` | Yes | Enrollment is independent of active and connectivity state. | Implemented | `ChangeEnrollmentRequest`, `DeviceManagementTest` |

Example request:

```json
{ "enrollmentStatus": "ENROLLED" }
```

## Device inventory filters

Endpoint: `GET /api/v1/devices`  
Roles: `ADMIN`, `OPERATOR`

| UI label | Query property | Type / values | Constraints | Frontend status | Evidence |
|---|---|---|---|---|---|
| Type | `deviceType` | `PHYSICAL`, `SIMULATED` | Optional | Implemented | `DeviceController`, `DeviceService` |
| Enrollment | `enrollmentStatus` | `PENDING`, `ENROLLED`, `SETUP_REQUIRED` | Optional | Implemented | `DeviceController`, `DeviceService` |
| Active | `active` | Boolean | Optional | Implemented | `DeviceController`, `DeviceService` |
| Connectivity | `connectivity` | `CONNECTED`, `STALE`, `DISCONNECTED`, `UNKNOWN` | Optional; computed from last-seen data | Implemented | `DeviceController`, `DeviceSpecifications` |
| Search | `q` | String | Optional; max 100; case-insensitive contains across device code, model, and serial | Implemented | `DeviceController`, `DeviceSpecifications` |
| Page | `page` | Integer | Default 0; minimum 0 | Implemented | `DeviceController` |
| Page size | `size` | Integer | Default 20; 1–100 | Implemented | `DeviceController` |
| Sort | `sort` | `deviceCode`, `createdAt`, `lastSeenAt` | Default `createdAt` | Implemented | `DeviceService` |
| Direction | `direction` | `asc`, `desc` | Default `desc` | Implemented | `DeviceService` |

## Device lifecycle actions

| UI action | Endpoint | Request body | Role | Frontend status | Evidence |
|---|---|---|---|---|---|
| Deactivate | `POST /api/v1/devices/{id}/deactivate` | None | `ADMIN` only | Implemented with confirmation; backend `DEVICE_IN_USE` errors are shown if assigned | `DeviceController`, `DeviceService`, `DeviceManagementTest` |
| Reactivate | `POST /api/v1/devices/{id}/reactivate` | None | `ADMIN` only | Implemented with confirmation | `DeviceController`, `DeviceService`, `DeviceManagementTest` |

Devices are never deleted. Connectivity is computed by Spring Boot and is never user-editable. `CONNECTED` only means recent data arrived; it does not indicate medical safety.

## Existing assignment workflow on the device page

Endpoint: `POST /api/v1/device-assignments`  
Request DTO: `AssignDeviceRequest`  
Roles: `ADMIN`, `OPERATOR`

| UI label | JSON property | Type / values | Required | Constraints and behavior | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Enrolled device | `deviceId` | UUID | Yes | Selected from active, enrolled devices. | Preserved | `AssignDeviceRequest`, `AssignmentController`, `DevicesPage` |
| Patient | `patientId` | UUID | Yes | Selected from active patients. Device and patient source types must match. | Preserved | `AssignDeviceRequest`, `AssignmentController`, `DevicesPage` |
| Confirm replacement | `replaceExisting` | Boolean | No; defaults to `false` | Sent as `true` only after explicit confirmation for supported assignment conflicts. | Preserved | `AssignDeviceRequest`, `AssignmentController`, `DevicesPage` |

Assignment release remains part of the later Assignment and Monitoring Session section.

## Section 4 backend gaps and discrepancies

No backend contract gap or discrepancy was found for Section 4. Deactivating an assigned device is intentionally rejected with `409 DEVICE_IN_USE`; the assignment must be released first. The frontend does not yet expose assignment release, which belongs to the later assignment section.

## Patient registration and profile

### Registration

Endpoint: `POST /api/v1/patients`  
Request DTO: `CreatePatientRequest` / `PatientProfileFields`  
Roles: `ADMIN`, `OPERATOR`

| UI label | JSON property | Type / values | Required | Constraints and behavior | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Full name | `fullName` | String | Yes | Trimmed; 1–150 characters. | Implemented | `CreatePatientRequest`, `PatientProfileFields`, `PatientManagementTest` |
| Preferred name or alias | `alias` | String or null | No | Maximum 100 characters; blank becomes null. | Implemented | `PatientProfileFields`, `PatientManagementTest` |
| Date of birth | `dateOfBirth` | `YYYY-MM-DD` date or null | No | Must be in the past and not before `1900-01-01`. | Implemented | `PatientProfileFields`, `PatientService`, `PatientManagementTest` |
| Gender | `gender` | Enum: `FEMALE`, `MALE`, `OTHER`, `UNDISCLOSED` | No | No default is assumed by the frontend. | Implemented | `PatientProfileFields`, `Gender`, `PatientManagementTest` |
| Monitoring source | `sourceType` | Enum: `PHYSICAL`, `SIMULATED` | Yes | Fixed at creation; a new patient starts `ACTIVE`. | Implemented | `CreatePatientRequest`, `PatientController`, `PatientService` |
| Contact block | `contact` | Object or omitted | No | Optional; if provided, supported fields are sent as a complete block. | Implemented | `CreatePatientRequest`, `ContactRequest` |
| Medical details block | `medicalDetails` | Object or omitted | No | Optional free text; if provided, supported fields are sent as a complete block. | Implemented | `CreatePatientRequest`, `MedicalDetailsRequest` |
| Patient code | `patientCode` | Server-generated string | Not accepted | Never editable; returned after creation, e.g. `PT-XXXXXXXX`. | Implemented | `PatientService`, `PatientManagementTest` |

Supported `contact` properties (all optional): `phone` (max 25; digits, spaces, `+ ( ) - .`), `email` (valid email, max 255; backend normalizes to lowercase), `addressLine` (max 500), `city` and `state` (max 100 each), `postalCode` (max 15), `emergencyContactName` (max 150), `emergencyContactPhone` (same validation as `phone`), and `emergencyContactRelationship` (max 50). Blank values are submitted as null. These fields are kept optional to minimize personal data collection.

Supported `medicalDetails` properties (all optional free text): `medicalHistory`, `medications`, and `notes` (max 5000 each), and `sleepDisorder` (max 150). The application does not interpret these notes.

Example request grounded in `backend/docs/api/PATIENTS.md`:

```json
{
  "fullName": "Synthetic Patient 01",
  "alias": "SP-01",
  "dateOfBirth": "1980-05-17",
  "gender": "FEMALE",
  "sourceType": "SIMULATED",
  "contact": { "phone": "+91 98300 12345", "city": "Kolkata" },
  "medicalDetails": { "sleepDisorder": "Suspected OSA", "notes": "..." }
}
```

### Profile and optional details updates

| UI workflow | Endpoint / method | JSON properties | Required / replacement behavior | Roles | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Patient profile | `PUT /api/v1/patients/{id}` | `fullName`, `alias`, `dateOfBirth`, `gender` | `fullName` required; full profile block is replaced, omitted/blank optional fields clear values. Source and code are immutable. | `ADMIN`, `OPERATOR` | Implemented | `UpdatePatientRequest`, `PatientProfileFields`, `PatientController` |
| Contact details | `PUT /api/v1/patients/{id}/contact` | All supported contact properties above | All optional; UI loads the full current block and submits every field to avoid accidental clearing. | `ADMIN`, `OPERATOR` | Implemented | `ContactRequest`, `PatientController`, `PatientManagementTest` |
| Medical details | `PUT /api/v1/patients/{id}/medical-details` | `medicalHistory`, `sleepDisorder`, `medications`, `notes` | All optional; UI loads the full current block and submits every field to avoid accidental clearing. | `ADMIN`, `OPERATOR` | Implemented | `MedicalDetailsRequest`, `PatientController`, `PatientManagementTest` |
| Patient status | `PATCH /api/v1/patients/{id}/status` | `status`: `ACTIVE` or `INACTIVE` | Confirmation required; inactive transition is rejected with `409 PATIENT_HAS_ACTIVE_DEVICE` until the device assignment is released. | `ADMIN` only | Implemented | `ChangePatientStatusRequest`, `PatientController`, `PatientService`, `PatientManagementTest` |

The patient list remains limited to summary data and does not expose date of birth, contact, or medical details. The profile uses `GET /api/v1/patients/{id}` for sensitive detail fields. `currentDevice`, `activeSession`, and `latestReading` are read-only server data; nullable reading values are never presented as zero. The profile links to assignment and to the existing monitoring workspace, which resolves the most recent session when available. A dedicated historical-session/report list remains part of the later session-history module.

## Section 5 backend gaps and discrepancies

No patient form contract discrepancy was found. The patient API does not provide a separate historical-session list in the patient detail response; the current profile therefore links to the existing monitoring workspace, while a dedicated history/report view remains deferred to its planned module.

## Device assignment and monitoring session

### Device assignment and release

| UI workflow | Endpoint / method | JSON properties | Required / replacement behavior | Roles | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Assign or replace a device | `POST /api/v1/device-assignments` | `deviceId`, `patientId`, `replaceExisting` | Device and patient are selected from active eligible records; source types must match. `replaceExisting` defaults to `false` and becomes `true` only after explicit conflict confirmation. | `ADMIN`, `OPERATOR` | Implemented | `AssignDeviceRequest`, `AssignmentController`, `AssignmentService`, `AssignmentTest` |
| Release an assignment | `POST /api/v1/device-assignments/{id}/release` | None | Uses the server-returned assignment ID. Releasing is safe to repeat; an active monitoring session causes `409 SESSION_ACTIVE`. | `ADMIN`, `OPERATOR` | Implemented | `AssignmentController`, `AssignmentService`, `AssignmentTest` |
| Read assignment detail/history | `GET /api/v1/device-assignments/{id}`, `GET /api/v1/device-assignments` | Query: `deviceId`, `patientId`, `active`, `page`, `size` | History is server-paginated and newest-first. Current device/patient mappings use their existing read DTOs. | `ADMIN`, `OPERATOR` | Current mappings and detail release flow implemented | `AssignmentController`, `AssignmentService` |

Assignment options include only active, ENROLLED devices compatible with the selected patient’s immutable source type. The backend remains authoritative for concurrent assignment conflicts and session locks; assignment history is retained by Spring Boot.

### Monitoring session lifecycle

| UI workflow | Endpoint / method | JSON properties | Required / replacement behavior | Roles | Frontend status | Evidence |
|---|---|---|---|---|---|---|
| Start monitoring | `POST /api/v1/sessions` | `patientId` required; `deviceAssignmentId` optional in the backend DTO | The patient must be ACTIVE and have an active assignment. The UI sends the displayed current assignment ID to detect stale state. It does not collect server-generated codes, timestamps, status, or `startedBy`. | `ADMIN`, `OPERATOR` | Implemented from patient monitoring workspace | `StartSessionRequest`, `SessionController`, `SessionService`, `SessionTest` |
| End session | `POST /api/v1/sessions/{id}/end` | None | Confirmation required; ENDED is final and repeating the same action is safe. | `ADMIN`, `OPERATOR` | Implemented in monitoring workspace and session list | `SessionController`, `SessionService`, `SessionTest` |
| Cancel session | `POST /api/v1/sessions/{id}/cancel` | None | Confirmation required; CANCELLED is final. Switching between ENDED and CANCELLED returns `409 INVALID_SESSION_TRANSITION`. | `ADMIN`, `OPERATOR` | Implemented in monitoring workspace and session list | `SessionController`, `SessionService`, `SessionTest` |
| List sessions | `GET /api/v1/sessions` | Query: `patientId`, `status`, `startedFrom`, `startedTo`, `page`, `size` | Newest-first server pagination; `startedFrom` is inclusive and `startedTo` is exclusive. | `ADMIN`, `OPERATOR` | Implemented with status/date filters and pagination | `SessionController`, `SessionService`, `SessionTest` |
| Read session detail | `GET /api/v1/sessions/{id}` | None | Server response includes session, patient, assignment, device, lifecycle timestamps, and computed duration. | `ADMIN`, `OPERATOR` | Used by the session detail page | `SessionController`, `SessionService`, `SessionResponse` |

Starting a SIMULATED monitoring session does not start the simulator. The session page and monitoring workspace label `SIMULATED` separately, display server session identifiers/timestamps, and expose end/cancel only for ACTIVE sessions. The sessions list reloads after actions and on manual refresh.

## Section 6 backend gaps and discrepancies

No backend gap was found. The guide describes `deviceAssignmentId` as required for session creation in one section, while the actual `StartSessionRequest` marks only `patientId` with `@NotNull`; the frontend nevertheless sends the current assignment ID for stale-screen protection.

## Live monitoring workspace

| UI data | Endpoint | Notes |
|---|---|---|
| Patient and active/recent session | `GET /api/v1/patients/{id}`, then `GET /api/v1/sessions` or `GET /api/v1/sessions/{id}` | A closed session remains viewable with its recorded end time. |
| Latest and historical sensor readings | `GET /api/v1/sessions/{id}/readings/latest`, `GET /api/v1/sessions/{id}/readings` | History is oldest-first and paginated. Null SpO₂/heart-rate values remain gaps; `signalQuality` is currently null. |
| AI prediction summary and history | `GET /api/v1/sessions/{id}/predictions/latest`, `GET /api/v1/sessions/{id}/predictions` | Prediction endpoints are isolated from patient/readings requests. An AI failure shows an unavailable warning and does not discard sensor data. |
| Simulator state for simulated sessions | `GET /api/v1/sessions/{id}/simulation` | Simulator control stays separate from session creation; React still calls Spring Boot only. |

The workspace polls active sessions every two seconds and refreshes patient/session/device details every fifth poll. Prediction output uses the backend's binary `NORMAL` / `APNEA_EVENT` classes; the apnea class is presented as “Possible event — review”. The score is the model's raw output for the window (shown as "model score"); it is not a calibrated probability, and overlapping windows are not counted as separate events or used to calculate clinical indices.

## Simulator management

Simulator controls are available only for an active `SIMULATED` monitoring session in live API mode. Starting a session does not start the simulator. The React application calls Spring Boot only; Spring Boot coordinates the internal simulator worker, which sends readings to Spring Boot ingestion and never connects directly to PostgreSQL or the AI service.

| UI action | Endpoint | Request | Behavior |
|---|---|---|---|
| Read simulation state | `GET /api/v1/sessions/{sessionId}/simulation` | None | Returns the backend run state and settings; `404` means no run has started. |
| Start simulation | `POST /api/v1/sessions/{sessionId}/simulation/start` | `scenarioId`, optional `seed`, `cadenceHz`, `playbackSpeed`, optional `qualityPreset` | Starts a run for an active simulated session and dispatches the worker command. |
| Pause simulation | `POST /api/v1/sessions/{sessionId}/simulation/pause` | None | Available while `RUNNING`. |
| Resume simulation | `POST /api/v1/sessions/{sessionId}/simulation/resume` | None | Available while `PAUSED`, `STOPPED`, or recoverable `FAILED`; resumes from the backend checkpoint. |
| Stop simulation | `POST /api/v1/sessions/{sessionId}/simulation/stop` | None | Available while `RUNNING` or `PAUSED`. |

Supported scenarios are `normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, and `moderate_hypopnea`. The worker also validates quality presets: `CLEAN`, `NOISY`, `TRANSIENT_DROPOUT`, `DEGRADED`, and `PROLONGED_DISCONNECT`; omitting the preset uses the default clean signal. Cadence is limited to 0.1–10 Hz, playback speed to 0.5–60, and a supplied seed must be a non-negative integer. These settings are immutable for an existing run because the backend has no update-settings endpoint.

The monitoring workspace displays backend status, last ingested step, and the backend update time. It polls simulator state with the other live session data and exposes only actions valid for the current run state. `STOPPED` and recoverable `FAILED` runs resume rather than starting a conflicting run; completed runs cannot be restarted within the same session. Sensor readings remain visible through the normal monitoring readings endpoints.

## Section 9 — Event review

Review is stored by the backend (migration `V7__prediction_reviews.sql`: `reviewed_by`, `reviewed_at`, `review_note` on `predictions`). The browser never keeps review state of its own.

| UI workflow | Endpoint | Request | Roles | Frontend status | Evidence |
|---|---|---|---|---|---|
| Mark a flagged window as reviewed (monitoring workspace and Event Review page) | `POST /api/v1/sessions/{sessionId}/predictions/{predictionId}/review` | Optional `note` (string, 0–1000 characters; blank is stored as none). Reviewer and time are server-set. | `ADMIN`, `OPERATOR` | Implemented | `ReviewPredictionRequest`, `PredictionReviewService`, `PredictionReviewTest` |
| Review queue | `GET /api/v1/prediction-reviews` | Query: `status` (`PENDING` default, `REVIEWED`, `ALL`), `patientId`, `from`, `to`, `page`, `size` (1–100) | `ADMIN`, `OPERATOR` | Implemented as the Event Review page (`/alerts`) | `ReviewQueueController`, `PredictionReviewTest` |
| Prediction history and latest | `GET /api/v1/sessions/{sessionId}/predictions`, `/predictions/latest` | Unchanged | `ADMIN`, `OPERATOR` | Implemented; each window now carries `reviewStatus`, `reviewedBy`, `reviewedAt`, `reviewNote` | `PredictionResponse`, `PredictionApiTest` |

Rules: only `NEEDS_REVIEW` windows can be reviewed (`409 PREDICTION_NOT_REVIEWABLE` otherwise); repeating a review returns the existing one and keeps the first reviewer; the model's class, score, status and input quality are never changed; each new review is audited without the note. A reviewed window stops counting as "needs review" on the dashboard.

Model status and class labels remain distinct from review: `NEEDS_REVIEW` is "Needs review", reviewed windows show "Reviewed", `APNEA_EVENT` is "Possible event — review", `REJECTED` is "Data quality issue" and `ERROR` is "Evaluation error". None of these labels implies a diagnosis, clinical safety or an event count. There is still no alert entity, threshold configuration or device-issue API; none is simulated.

## Section 10 — Session history and reports

Session history uses the server-paginated `GET /api/v1/sessions` contract with the supported `patientId`, `status`, `startedFrom` and `startedTo` filters. Each row links to `GET /api/v1/sessions/{id}` and to the session report.

| UI workflow | Endpoint | Notes | Roles | Frontend status | Evidence |
|---|---|---|---|---|---|
| Session report | `GET /api/v1/sessions/{id}/report` | Gathered by the server: session, patient (code, name, alias, source only), device, simulator settings, reading totals with missing counts, one-minute reading series, every model window with review data, window summary. Audited as `SESSION_REPORT_GENERATED`. | `ADMIN`, `OPERATOR` | Implemented at `/sessions/:sessionId/report`: charts with gaps, window list, JSON download, print / save as PDF | `ReportController`, `ReportService`, `SessionReportTest`, `docs/api/REPORTS.md` |

The report counts windows, not events, and calculates no AHI, ODI or other clinical index. It contains no contact details, date of birth or medical notes. "Print / Save as PDF" uses the browser's print dialog on the server-built report (the on-screen window list shows the first rows, and printing shows all of them).

## Account and password

| UI workflow | Endpoint | JSON properties | Rules | Frontend status | Evidence |
|---|---|---|---|---|---|
| Change own password | `POST /api/v1/auth/password` | `currentPassword` (required), `newPassword` (12–72 characters) | `204`; the current session stays valid and the user's other sessions end. Wrong current password returns `400 CURRENT_PASSWORD_INCORRECT` (shown on the field, never signing the user out). The UI also checks the confirmation and that the new password differs. No password is stored in browser storage. | Implemented at `/account` (profile menu → Account & password) | `ChangePasswordRequest`, `AuthController`, `AuthFlowTest`, `AccountPage.test.jsx` |

## Section 11 — Admin staff management

The `/staff` route is Admin-only in the frontend and links from the sidebar only for `ADMIN`; Spring Security and `UserController` independently enforce the role for every `/api/v1/users/**` request. The staff directory uses server-paginated `GET /api/v1/users` with the supported username/email search, role, active-state, and paging filters. User responses expose account metadata only and never include password hashes.

Account creation sends only `username`, `email`, and `role` to `POST /api/v1/users`. The server generates and returns a 16-character temporary password once; the UI displays it in transient component state, does not persist it to browser storage, and clears it when dismissed. Password reset uses the same one-time display behavior. Staff change the temporary password after signing in on the Account page (`/account`).

Role changes, deactivation, and password reset require confirmation. Reactivation is available for inactive accounts; account deletion is not offered. The backend remains authoritative for duplicate accounts, self-action restrictions, retaining at least one active Admin, session invalidation, and audit entries. Mock API mode uses synthetic in-memory accounts and does not change backend users.
