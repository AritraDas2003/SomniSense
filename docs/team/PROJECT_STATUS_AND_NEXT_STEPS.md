# SOMNISENSE — Project Status, Verified Capabilities & Next Steps

- **Baseline Branch:** `stage4/continuous-monitoring-simulator`
- **Audit & Deployment Horizon:** Phase 4.6 Complete (`SOMNISENSE-MCA-RC1` + 2026-11-30 Primary Repository Migration)
- **Authoritative Primary Repository (`origin`):** `lordsins000/SomniSense-Minor-Project-Final` (`main` @ `c4942a69`, `stage4` @ `e7272fec`)
- **Secondary Team Repository (`team`):** `AritraDas2003/SomniSense` (`stage4` @ `e7272fec`; `main` untouched @ `fab7d3da`)

---

## 1. Implemented and Verified Capabilities

All runtime capabilities below were verified in Phase 4.5 (`SOMNISENSE-MCA-RC1`) on Workstation 1 without altering frozen Model C `phase7_model_c:1.0.0`, Sensor Quality Engine `phase3b_sqe:1.0.1`, PostgreSQL `19.0`, or Flyway `V1`–`V8`:

| Area | Implemented & Verified Status | Evidence Reference |
|---|---|---|
| Full-Stack Docker Compose | 5 containers (`postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend`) `healthy`; only `127.0.0.1:8088` exposed | [`SOMNISENSE_PHASE_4_3A_POSTGRESQL_REMEDIATION_REPORT.md`](../qa/phase4_3a/SOMNISENSE_PHASE_4_3A_POSTGRESQL_REMEDIATION_REPORT.md) |
| Database Persistence & Schema | PostgreSQL `19.0`, Flyway `V1`–`V8` (`clean-disabled=true`), Hibernate `ddl-auto=validate`, PG 19 persistence across `stop` -> `start -NoBuild` | [`SOMNISENSE_PHASE_4_3A_DATABASE_HEALTH_AND_INTEGRITY_REPORT.md`](../qa/phase4_3a/SOMNISENSE_PHASE_4_3A_DATABASE_HEALTH_AND_INTEGRITY_REPORT.md) |
| Frozen AI Inference Service | Model C `phase7_model_c:1.0.0` (`16` features, `threshold=0.50`, SHA-256 & schema digest verified on startup at `/internal/ai/ready`) | [`DOCKER_ARCHITECTURE.md`](../deployment/DOCKER_ARCHITECTURE.md) |
| Sensor Quality Engine | SQE `phase3b_sqe:1.0.1` enforcing completeness, range plausibility, baseline checks, joint freezes (`>=180s`), and clinical-review gating | [`SOMNISENSE_SQE_SUCCESSOR_VERSION_AUDIT.md`](../qa/phase4_1/SOMNISENSE_SQE_SUCCESSOR_VERSION_AUDIT.md) |
| Continuous Monitoring & Simulator | Deterministic `1 Hz` simulator (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`), scheduler, backfill & `workerGeneration` fencing | [`SOMNISENSE_ROLLING_BASELINE_BACKFILL_INVESTIGATION.md`](../qa/phase4_1/SOMNISENSE_ROLLING_BASELINE_BACKFILL_INVESTIGATION.md) |
| Integrated React 19 UI | Live patient workspace (`Overview`, `Trends & Signals`, `AI Analysis`, `Session & Device`), simulator panel, gap preservation, light/dark themes | [`SOMNISENSE_PHASE_4_2B_FRONTEND_INTEGRATION_REPORT.md`](../qa/phase4_2/SOMNISENSE_PHASE_4_2B_FRONTEND_INTEGRATION_REPORT.md) |
| Auth, CSRF & RBAC | HttpOnly session auth, `X-XSRF-TOKEN` enforcement, `ADMIN` / `OPERATOR` guards, self-service password rotation endpoint (`POST /api/v1/auth/password`) | [`SOMNISENSE_PHASE_4_2B_API_AND_SECURITY_VERIFICATION.md`](../qa/phase4_2/SOMNISENSE_PHASE_4_2B_API_AND_SECURITY_VERIFICATION.md) |
| Backup & Operational Tooling | `backup.ps1` / `backup.sh` custom-format `pg_dump -Fc`, isolated temporary DB restore test, read-only `doctor.ps1` & `health-check.ps1` | [`SOMNISENSE_PHASE_4_4_BACKUP_AND_RECOVERY_REPORT.md`](../qa/phase4_4/SOMNISENSE_PHASE_4_4_BACKUP_AND_RECOVERY_REPORT.md) |
| Full-System QA Baseline | Backend `222/222` (isolated PG19), AI `22/22`, Sim `10/10`, Phase 3D `10/10`, Phase 3E `3/3`, FE `15/15` + `0` lint errors, E2E + `609.84s` stability run | [`SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md`](../qa/phase4_5/SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md) |
| Dual-Repo Ownership Migration | Standalone primary `lordsins000/SomniSense-Minor-Project-Final` established (`origin/main` @ `c4942a69`, `origin/stage4` @ `e7272fec`); `team/stage4` synced; `.env.docker` & UCDDB CSV excluded | [`SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md`](../qa/phase4_6/SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md) |

---

## 2. Prepared but Externally Unvalidated Research Pipelines

- **MESA Sleep External Evaluation Pipeline (Phase 3D-A / 3D-C):** Dataset mapping, governance controls, and evaluation scripts are implemented and dry-run tested (`10/10`), **not** yet executed to report external confirmatory performance because formal MESA Sleep dataset access approval remains pending.
- **UCDDB Exploratory Pilot (Phase 3D-B):** Completed solely as an exploratory cross-cohort domain-shift analysis (`ucddb_window_level_audit.csv` retained locally and git-ignored for data governance); findings highlight cohort-shift sensitivity and **must not** be presented as clinical validation accuracy.

---

## 3. Pending Team Activities (Human Execution Required)

1. **GitHub Collaborator Acceptance & Local Doc Publication:**
   - Have `AritraDas2003` accept GitHub invitation ID `347429382` on `lordsins000/SomniSense-Minor-Project-Final`.
   - Commit and push the post-migration team-structure, freeze/checklist/status reconciliations, and Phase 4.6 audit/reconciliation reports (currently uncommitted locally above `e7272fec`) onto `stage4/continuous-monitoring-simulator` (`origin` & `team`) and merge into `origin/main` only.
2. **Manual Credential Hygiene (`P45-SEC-01`):**
   - Project Lead (`Debjit Ghosh`) rotates the initial workstation bootstrap admin password via `POST /api/v1/auth/password`.
3. **Independent Five-Member Workstation Onboarding (`1/5` Complete):**
   - `Debjit Ghosh` — Workstation 1 verified (`127.0.0.1:8088`).
   - `Aritra Das`, `Anurag Roy`, `Diya Laha`, `Koninika Biswas` — **Pending independent verification** (`setup` -> `start`, Exercises 1–10, and module-level contribution confirmation in [`TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md`](TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md)).
4. **Feedback Triage, Rehearsal & Freeze Activation:**
   - Collect genuine setup/demo feedback in [`TEAM_FEEDBACK_AND_DEFECT_REGISTER.md`](TEAM_FEEDBACK_AND_DEFECT_REGISTER.md), run the five-member demonstration rehearsal ([`SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](SOMNISENSE_DEMONSTRATION_RUNBOOK.md)), and record unanimous 5-member sign-off in [`SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md`](SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md) *(freeze remains `NOT YET ACTIVE`)*.

---

## 4. Future Engineering Roadmap (Out of Scope for Current MCA Submission)

1. **Formal External Clinical Validation:** Execute frozen Model C (`phase7_model_c:1.0.0`) evaluation on approved MESA Sleep / external multi-site PSG cohorts and perform formal probability calibration assessment.
2. **Physical Wearable Telemetry Integration:** Replace simulated `1 Hz` signals with authenticated BLE / gateway MQTT/HTTPS wearable oximetry streams, real-time buffering, and clock-skew handling.
3. **Production Deployment Hardening:** Add external HTTPS/TLS reverse-proxy termination, managed secret store, immutable `@sha256:` image digest pinning across all service Dockerfiles, automated off-host backups, and centralized log aggregation.
4. **In-App Staff & Password UI:** Build frontend UI views for password rotation and `ADMIN` user management (backing Spring Boot endpoints already exist).

---

## 5. Academic Submission Requirements (Phase 4.7 Readiness Gate)

- **Honest Non-Clinical Scope:** Maintain explicit disclosure that SOMNISENSE is an academic research software prototype using synthetic telemetry and archived SHHS `v0.21.0` cohort training (`ECE = 8.03%` uncalibrated logistic scores; no clinical clearance).
- **Technical Invariants Preserved:** Keep frozen Model C `phase7_model_c:1.0.0`, SQE `phase3b_sqe:1.0.1`, PostgreSQL `19.0`, Flyway `V1`–`V8`, and the five-service Docker topology unchanged through final submission.
- **Confirmed Team & Contribution Ledger:** Finalize module-level documentation (leaving unverified modules explicitly marked pending until confirmed; never fabricating Git authorship) and verify all 5 presenters rehearse their assigned speaking segments.
- **Pre-Demo Backup & Safe Recovery:** Capture a verified `pg_dump -Fc` snapshot via `.\scripts\docker\backup.ps1` before live academic evaluation and keep `stop.ps1` -> `start.ps1 -NoBuild` ready (`never down -v`).

---

## 6. Known Technical, Clinical & AI Limitations (Must Be Disclosed Honestly)

1. **Dataset Provenance:** Model C `v1.0.0` was trained and internally tested on curated SHHS `v0.21.0` cohort windows; cross-cohort generalization remains unconfirmed pending external validation.
2. **Synthetic Telemetry Only:** All `simulator-worker` waveforms are deterministic mathematical models designed for systems testing, **not** clinical recordings.
3. **Exploratory Domain Shift:** Phase 3D-B UCDDB exploratory analysis observed distribution shift and elevated false-positive propensity under cohort/acquisition mismatch.
4. **Heuristic Quality Rules:** SQE `v1.0.1` completeness and artifact checks are engineering safety heuristics, not clinically cleared criteria.
5. **Non-Clinical Prototype Status:** Zero regulatory clearance; must never be used for medical diagnosis or triage.
6. **Single-Host Compose Scope & Image Tags:** Verified in single-host workstation runs (`10`-min stability test), not multi-node HA; secondary base images (`Dockerfile`s outside pinned PG `19.0`) use major/minor version tags rather than `@sha256:` digests.

---

## 7. Master Documentation Index

- **Repository Entry Point:** [`README.md`](../../README.md)
- **Team, Onboarding & Demo Guides:**
  - [`TEAM_HANDOVER_GUIDE.md`](TEAM_HANDOVER_GUIDE.md) · [`SOMNISENSE_SYSTEM_FAMILIARISATION_GUIDE.md`](SOMNISENSE_SYSTEM_FAMILIARISATION_GUIDE.md) · [`TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md`](TEAM_RESPONSIBILITY_AND_CONTRIBUTION_MATRIX.md) · [`TEAM_SYSTEM_PRACTICAL_EXERCISES.md`](TEAM_SYSTEM_PRACTICAL_EXERCISES.md)
  - [`SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](SOMNISENSE_DEMONSTRATION_RUNBOOK.md) · [`TEAM_SECURITY_AND_CREDENTIAL_POLICY.md`](TEAM_SECURITY_AND_CREDENTIAL_POLICY.md) · [`TEAM_FEEDBACK_AND_DEFECT_REGISTER.md`](TEAM_FEEDBACK_AND_DEFECT_REGISTER.md) · [`SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md`](SOMNISENSE_FEATURE_FREEZE_PROPOSAL.md) · [`TEAM_RELEASE_CHECKLIST.md`](TEAM_RELEASE_CHECKLIST.md)
- **Deployment & Operations Runbooks:**
  - [`DOCKER_SETUP_GUIDE.md`](../deployment/DOCKER_SETUP_GUIDE.md) · [`DOCKER_ARCHITECTURE.md`](../deployment/DOCKER_ARCHITECTURE.md) · [`DOCKER_SECURITY_AND_DATA_PERSISTENCE.md`](../deployment/DOCKER_SECURITY_AND_DATA_PERSISTENCE.md) · [`DOCKER_TROUBLESHOOTING.md`](../deployment/DOCKER_TROUBLESHOOTING.md) · [`DATABASE_BACKUP_AND_RESTORE.md`](../deployment/DATABASE_BACKUP_AND_RESTORE.md) · [`OPERATIONS_AND_HEALTH_MONITORING.md`](../deployment/OPERATIONS_AND_HEALTH_MONITORING.md)
- **Phase 4.4–4.6 Acceptance, Migration & Audit Reports:**
  - [`SOMNISENSE_PHASE_4_4_FINAL_ACCEPTANCE_REPORT.md`](../qa/phase4_4/SOMNISENSE_PHASE_4_4_FINAL_ACCEPTANCE_REPORT.md) · [`SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md`](../qa/phase4_5/SOMNISENSE_RELEASE_CANDIDATE_MANIFEST.md) · [`SOMNISENSE_PHASE_4_5_FINAL_ACCEPTANCE_REPORT.md`](../qa/phase4_5/SOMNISENSE_PHASE_4_5_FINAL_ACCEPTANCE_REPORT.md)
  - [`GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md`](../qa/phase4_6/GITHUB_CONTRIBUTOR_ATTRIBUTION_AUDIT.md) · [`RECOMMENDED_GIT_INTEGRATION_PLAN.md`](../qa/phase4_6/RECOMMENDED_GIT_INTEGRATION_PLAN.md) *(Historical pre-migration plan)* · [`SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md`](../qa/phase4_6/SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md)
  - [`SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md`](../qa/phase4_6/SOMNISENSE_PRIMARY_AND_DUAL_REPOSITORY_MIGRATION_COMPLETION_REPORT.md) · [`SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md`](../qa/phase4_6/SOMNISENSE_OFFICIAL_TEAM_STRUCTURE_UPDATE_REPORT.md) · [`SOMNISENSE_CURRENT_REPOSITORY_AUDIT.md`](../qa/phase4_6/SOMNISENSE_CURRENT_REPOSITORY_AUDIT.md) · [`SOMNISENSE_POST_MIGRATION_DOCUMENTATION_RECONCILIATION_REPORT.md`](../qa/phase4_6/SOMNISENSE_POST_MIGRATION_DOCUMENTATION_RECONCILIATION_REPORT.md)
