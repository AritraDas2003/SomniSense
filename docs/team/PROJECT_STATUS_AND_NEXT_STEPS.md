# SOMNISENSE — Project Status, Verified Capabilities & Next Steps

**Baseline Branch:** `stage4/continuous-monitoring-simulator`  
**Audit & Deployment Horizon:** Through Phase 4.6 (Provisional RC `SOMNISENSE-MCA-RC1` — Team Integration & Presentation Readiness)

---

## 1. Verified & Completed Features (As of Phase 4.6 / `SOMNISENSE-MCA-RC1`)

| Area | Verified Implementation Status | Verification Reference |
|---|---|---|
| Full-Stack Docker Compose | 5 containers (`postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend`) running `healthy` with internal-only DB/AI/Simulator ports | [`docs/qa/phase4_3a/`](../qa/phase4_3a/SOMNISENSE_PHASE_4_3A_POSTGRESQL_REMEDIATION_REPORT.md) |
| Database Persistence & Schema | PostgreSQL `19.0`, Flyway `V1`–`V8` (`clean-disabled=true`), Hibernate `ddl-auto=validate`, PG19 volume persistence verified across `stop` -> `start -NoBuild` | [`docs/qa/phase4_3a/`](../qa/phase4_3a/SOMNISENSE_PHASE_4_3A_DATABASE_HEALTH_AND_INTEGRITY_REPORT.md) |
| Frozen AI Inference Service | Model C `phase7_model_c:1.0.0` (SHA-256 & feature schema verified on startup at `/internal/ai/ready`) | [`docs/deployment/DOCKER_ARCHITECTURE.md`](../deployment/DOCKER_ARCHITECTURE.md) |
| Sensor Quality Engine | SQE `phase3b_sqe:1.0.1` enforcing data completeness, range plausibility, baseline checks, and clinical-review escalation on poor/invalid windows | [`docs/qa/phase4_1/SOMNISENSE_SQE_SUCCESSOR_VERSION_AUDIT.md`](../qa/phase4_1/SOMNISENSE_SQE_SUCCESSOR_VERSION_AUDIT.md) |
| Continuous Monitoring & Simulator | Deterministic multi-scenario waveform streaming (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`), scheduler + backfill predictions | [`docs/qa/phase4_1/SOMNISENSE_ROLLING_BASELINE_BACKFILL_INVESTIGATION.md`](../qa/phase4_1/SOMNISENSE_ROLLING_BASELINE_BACKFILL_INVESTIGATION.md) |
| Integrated React UI | Integrated patient monitoring workspace (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), simulator panel, light/dark themes, responsive layout | [`docs/qa/phase4_2/SOMNISENSE_PHASE_4_2B_FRONTEND_INTEGRATION_REPORT.md`](../qa/phase4_2/SOMNISENSE_PHASE_4_2B_FRONTEND_INTEGRATION_REPORT.md) |
| Auth, CSRF & RBAC | HttpOnly session auth, `X-XSRF-TOKEN` enforcement, `ADMIN` / `OPERATOR` role guards, self-service password rotation (`POST /api/v1/auth/password`) | [`docs/qa/phase4_2/SOMNISENSE_PHASE_4_2B_API_AND_SECURITY_VERIFICATION.md`](../qa/phase4_2/SOMNISENSE_PHASE_4_2B_API_AND_SECURITY_VERIFICATION.md) |
| Backup & Operational Tooling | `backup.ps1` / `backup.sh` custom-format `pg_dump -Fc`, isolated temporary DB restore verification, read-only `doctor.ps1` diagnostics | [`docs/qa/phase4_4/`](../qa/phase4_4/SOMNISENSE_PHASE_4_4_BACKUP_AND_RECOVERY_REPORT.md) |
| Full-System QA & Release Candidate | Phase 4.5 re-run (`222/222` BE on isolated PG19, `22/22` AI, `10/10` Sim, `10/10` 3D, `3/3` 3E, `15/15` FE + lint/build), Docker E2E (`1440×900`/`820×1180`/`390×844`), 10-min stability (`619` readings, `56` preds, `0` restarts/`0` 5xx) | [`SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md`](../qa/phase4_5/SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md) |

> **Verified Phase 4.5 Runtime Baseline Note:** All host and container suites listed above were freshly executed cleanly in Phase 4.5 without changing source logic, frozen Model C artifacts, SQE rules, or Flyway `V1`–`V8` (`SOMNISENSE-MCA-RC1` verdict: **PASS**). Teammate multi-workstation onboarding, manual admin password rotation, and approved Git integration remain open human steps tracked in Phase 4.6.

---

## 2. Implemented Pipeline Preparation — Not Yet Externally Validated

- **External Validation Pipeline (Phase 3D-A / 3D-C):** Dataset-mapping, governance, and evaluation harness artifacts for independent PSG evaluation (including MESA Sleep access preparation) are built in code/docs, **not** yet executed to produce clinical confirmatory accuracy metrics because formal MESA dataset access approval has not yet been granted.
- **UCDDB Exploratory Pilot (Phase 3D-B):** Completed purely as an exploratory domain-shift investigation; findings highlighted sensitivity/positive-shift differences across acquisition cohorts and **must not** be reported as clinical validation accuracy.

---

## 3. Not Yet Implemented / Future Research & Engineering Roadmap

1. **Formal External Clinical Validation:** Execute frozen Model C evaluation on approved MESA Sleep / external multi-site PSG cohorts under strict subject-level independence.
2. **Real Hardware Wearable Ingestion:** Replace simulated telemetry with authenticated BLE / gateway MQTT/HTTPS wearable streams with real-time packet buffering and clock skew handling.
3. **Production Deployment Hardening:** Add external HTTPS/TLS reverse proxy termination, managed secrets store, immutable digest (`@sha256`) pinning across all Docker base images (Section 3 of Phase 4.4 QA reports), automated scheduled off-host backups, and centralized log aggregation.
4. **In-UI Staff Management & Self-Service Password Dialog:** Add frontend UI screens for password rotation and `ADMIN` user management (endpoints already exist in backend `AuthController` and `UserController`).

---

## 4. Known Technical, Clinical & AI Limitations (Must Be Disclosed Honestly)

1. **Dataset Provenance:** Model C `v1.0.0` was trained and internally tested on curated SHHS `v0.21.0` cohort windows; cross-population generalization outside SHHS remains unconfirmed pending external validation.
2. **Synthetic Telemetry Only:** All waveform channels produced by `simulator-worker` are mathematical approximations designed for end-to-end systems verification, **not** physiological ground truth.
3. **Exploratory Domain Shift:** Phase 3D-B UCDDB exploratory analysis observed distribution shift and elevated false-positive propensity under sensor/cohort shift.
4. **Heuristic Quality Thresholds:** SQE `v1.0.1` completeness and artifact rules protect against silent garbage predictions but are engineering safeguards, not FDA/CE-cleared clinical criteria.
5. **Non-Clinical Prototype Status:** SOMNISENSE has zero regulatory clearance and must never be used for patient diagnosis, triage, or medical decision-making.
6. **Single-Host Compose Topology:** Designed for local academic evaluation and team demonstration, not high-availability multi-node production failover.
7. **Image Tag Reproducibility:** While `postgres:19.0-alpine3.23` has a recorded local repo digest in Phase 4.4 inspection, other `Dockerfile` `FROM` statements currently pin minor/major tags (`21-jre-alpine`, `3.14-slim-trixie`, `24-alpine`, `1.28-alpine`) rather than immutable `@sha256` digests.

---

## 5. Master Documentation Index

- **Repository Overview:**
  - [`README.md`](../../README.md) (Primary GitHub landing presentation, credits & quick start)
- **Team, Onboarding & Demo Guides:**
  - [`TEAM_HANDOVER_GUIDE.md`](TEAM_HANDOVER_GUIDE.md)
  - [`SOMNISENSE_SYSTEM_FAMILIARISATION_GUIDE.md`](SOMNISENSE_SYSTEM_FAMILIARISATION_GUIDE.md)
  - [`TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md`](TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md)
  - [`TEAM_SYSTEM_PRACTICAL_EXERCISES.md`](TEAM_SYSTEM_PRACTICAL_EXERCISES.md)
  - [`SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](SOMNISENSE_DEMONSTRATION_RUNBOOK.md)
  - [`TEAM_SECURITY_AND_CREDENTIAL_POLICY.md`](TEAM_SECURITY_AND_CREDENTIAL_POLICY.md)
  - [`TEAM_FEEDBACK_AND_DEFECT_REGISTER.md`](TEAM_FEEDBACK_AND_DEFECT_REGISTER.md)
  - [`SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md`](SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md)
  - [`TEAM_RELEASE_CHECKLIST.md`](TEAM_RELEASE_CHECKLIST.md)
- **Deployment & Operations Runbooks:**
  - [`DOCKER_SETUP_GUIDE.md`](../deployment/DOCKER_SETUP_GUIDE.md)
  - [`DOCKER_ARCHITECTURE.md`](../deployment/DOCKER_ARCHITECTURE.md)
  - [`DOCKER_SECURITY_AND_DATA_PERSISTENCE.md`](../deployment/DOCKER_SECURITY_AND_DATA_PERSISTENCE.md)
  - [`DOCKER_TROUBLESHOOTING.md`](../deployment/DOCKER_TROUBLESHOOTING.md)
  - [`DATABASE_BACKUP_AND_RESTORE.md`](../deployment/DATABASE_BACKUP_AND_RESTORE.md)
  - [`OPERATIONS_AND_HEALTH_MONITORING.md`](../deployment/OPERATIONS_AND_HEALTH_MONITORING.md)
- **Phase 4.4–4.6 Acceptance, Attribution & QA Reports:**
  - [`SOMNISENSE_PHASE_4_4_FINAL_ACCEPTANCE_REPORT.md`](../qa/phase4_4/SOMNISENSE_PHASE_4_4_FINAL_ACCEPTANCE_REPORT.md)
  - [`SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md`](../qa/phase4_5/SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md)
  - [`SOMNISENSE_PHASE_4_5_FINAL_ACCEPTANCE_REPORT.md`](../qa/phase4_5/SOMNISENSE_PHASE_4_5_FINAL_ACCEPTANCE_REPORT.md)
  - [`RECOMMENDED_GIT_INTEGRATION_PLAN.md`](../qa/phase4_6/RECOMMENDED_GIT_INTEGRATION_PLAN.md)
  - [`GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md`](../qa/phase4_6/GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md)
  - [`SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md`](../qa/phase4_6/SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md)
