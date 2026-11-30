# SOMNISENSE — Team Release & Pre-Submission Checklist

Use this checklist before every team member setup, live academic demonstration, or branch handover milestone.

## 1. Environment & Prerequisites
- [ ] Docker Desktop (WSL2 backend on Windows) or Docker Engine + Compose v2+ is running (`docker info` exits `0`).
- [ ] Minimum 8 GB host RAM (16 GB recommended) and 8 GB free disk space verified.
- [ ] Workstation checked out to agreed branch (`stage4/continuous-monitoring-simulator`).

## 2. Secret & Credential Hygiene
- [ ] Private `.env.docker` generated locally via `.\scripts\docker\setup.ps1` (or `./scripts/docker/setup.sh`).
- [ ] `.env.docker` keys (`POSTGRES_PASSWORD`, `SOMNISENSE_ADMIN_PASSWORD`, `INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`) are distinct and unshared.
- [ ] Initial bootstrap admin password rotated via `POST /api/v1/auth/password` immediately after first login if ever displayed or potentially exposed.
- [ ] No passwords, cookies, or `.env.docker` values appear in terminal logs, screenshots, slides, or reports.

## 3. Git Repository Hygiene
- [ ] `git check-ignore -v .env.docker` confirms `.env.docker` is ignored.
- [ ] `git check-ignore -v backups/sample.dump` confirms backup dumps are ignored.
- [ ] `git status --short` inspected before staging so no temporary artifacts, local backups, or secrets enter commits.
- [ ] Local Phase 4.2B–4.4 work cleanly reviewed and committed before syncing across the 5-member team.

## 4. Docker Image & Container Health
- [ ] `.\scripts\docker\start.ps1` (or `start.sh`) launches cleanly.
- [ ] `.\scripts\docker\status.ps1` shows `postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend` all `running` and `healthy` with `0` crash restarts.
- [ ] `.\scripts\docker\doctor.ps1` exits `0` with only `127.0.0.1:8088` exposed on the host.

## 5. Database Schema & Persistence
- [ ] Flyway `V1`–`V8` reports all 8 migrations applied cleanly (`flyway_schema_history`).
- [ ] `PGDATA` resides inside `/var/lib/postgresql/19/docker` backed by persistent named volume `somnisense_postgres_data`.
- [ ] Persistence verified across `.\scripts\docker\stop.ps1` -> `.\scripts\docker\start.ps1 -NoBuild` (never `down -v`).

## 6. Authentication, CSRF & RBAC
- [ ] Unauthenticated protected API calls return `401 Unauthorized`.
- [ ] Mutating authenticated requests missing `X-XSRF-TOKEN` return `403 Forbidden`.
- [ ] Login via `/login` succeeds cleanly and protected UI navigation redirects when signed out.
- [ ] Synthetic-only test staff/patients respected; role separation (`ADMIN`, `OPERATOR`) intact.

## 7. Live Monitoring, Simulator & AI Verification
- [ ] `AI_READY` reports frozen `phase7_model_c:1.0.0` with matching model & schema SHA-256 checksums.
- [ ] Simulator scenarios (`normal_sleep`, `severe_osa`, `cheyne_stokes_csa`, `moderate_hypopnea`) stream readings into patient waveforms.
- [ ] `AI Analysis` and SQE `v1.0.1` render prediction, confidence, quality status, and clinical review indicators without console errors.
- [ ] Light and dark themes render cleanly across desktop and mobile viewports.

## 8. Backup & Isolated Restore Readiness
- [ ] Clean pre-demo `.dump` snapshot created with `.\scripts\docker\backup.ps1` (or `backup.sh`).
- [ ] `pg_restore --list` verification passes on the backup file.
- [ ] Restore path confirmed using an isolated temporary database or volume before overwriting any active database.

## 9. Demonstration Preparation
- [ ] Incognito/clean browser session tested against `http://127.0.0.1:8088` *(avoid Windows `localhost` IPv6 fallback delay)* within 15 minutes of demo start.
- [ ] [`SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](SOMNISENSE_DEMONSTRATION_RUNBOOK.md) & 5-member presentation script rehearsed end-to-end without exposing `.env.docker`.
- [ ] Safe recovery commands (`status.ps1`, `logs.ps1`, `stop.ps1`, `start.ps1 -NoBuild`) staged in a secondary terminal.

## 10. Academic Submission & Honest Disclosure
- [ ] Limitations documented transparently (SHHS training provenance, synthetic simulator signals, UCDDB exploratory pilot caveat, pending MESA confirmatory access, non-clinical research scope).
- [ ] Frozen Model C `v1.0.0` artifacts and `SomniSense` read-only reference directory remain completely unmodified.
- [ ] Phase 4.4–4.6 QA reports and sanitized evidence exist under `docs/qa/phase4_4/`, `docs/qa/phase4_5/`, and [`docs/qa/phase4_6/`](../qa/phase4_6/SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md).

## 11. Phase 4.6 Team Onboarding, Git Sync & Attribution Gates
- [ ] Local administrator password on Workstation 1 manually rotated via `POST /api/v1/auth/password` (`audit_logs` records password update).
- [ ] Project Lead Git identity (`user.name` / verified `lordsins000` email) confirmed before committing Phase 4.2B–4.6 work.
- [ ] Approved commit/push plan ([`RECOMMENDED_GIT_INTEGRATION_PLAN.md`](../qa/phase4_6/RECOMMENDED_GIT_INTEGRATION_PLAN.md)) executed onto canonical remote and merged into default branch cleanly.
- [ ] Members 2–5 independently pulled, ran `setup` + `start`, completed Exercises 1–10, and signed off in [`TEAM_HANDOVER_GUIDE.md`](TEAM_HANDOVER_GUIDE.md#teammate-onboarding-status-tracker).
- [ ] Root [`README.md`](../../README.md) & team credits reviewed and confirmed by all 5 members; canonical repo rename (`SomniSense-Minor-Project-Final`) executed by `AritraDas2003` if approved.
