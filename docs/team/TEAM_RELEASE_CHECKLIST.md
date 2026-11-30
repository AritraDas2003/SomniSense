# SOMNISENSE — Team Release & Pre-Submission Checklist

**Evidence Status Legend:** Items marked `[x]` are **repo-wide or baseline gates directly verified by repository evidence** as of 2026-11-30 (`stage4/continuous-monitoring-simulator` @ `e7272fec`, `origin/main` @ `c4942a69`). Items marked `[ ]` remain **open human actions, pre-demo checks, or independent verification gates across Aritra Das, Anurag Roy, Diya Laha, and Koninika Biswas** (Workstation 1 Phase 4.5 verification is noted inline where evidenced without bypassing per-workstation checks).

---

## 1. Environment & Prerequisites
- [ ] Docker Desktop (WSL2 backend on Windows) or Docker Engine + Compose v2+ running cleanly across all 5 workstations *(Workstation 1 verified `Docker 29.9.3` / `Compose v5.7.1`; teammates pending)*.
- [ ] Minimum 8 GB host RAM (16 GB recommended) and 8 GB free disk space verified per workstation *(Workstation 1 verified; teammates pending)*.
- [ ] Workstation checked out to `stage4/continuous-monitoring-simulator` *(Workstation 1 verified @ `e7272fec`; teammates pending pull/clone)*.

## 2. Secret & Credential Hygiene
- [ ] Private `.env.docker` generated locally via `.\scripts\docker\setup.ps1` (or `./scripts/docker/setup.sh`) *(Workstation 1 verified; teammates pending)*.
- [ ] `.env.docker` keys (`POSTGRES_PASSWORD`, `SOMNISENSE_ADMIN_PASSWORD`, `INGESTION_API_KEY`, `AI_SERVICE_API_KEY`, `SIM_WORKER_INTERNAL_KEY`) verified distinct and unshared *(Workstation 1 verified; teammates pending)*.
- [ ] Initial bootstrap admin password manually rotated via `POST /api/v1/auth/password` (`P45-SEC-01` — **OPEN on Workstation 1** and required on every teammate setup).
- [ ] Zero passwords, cookies, or `.env.docker` values appear in demo terminal logs, screenshots, slides, or reports *(repo tracked scan: `0` leaks; enforce during live demos)*.

## 3. Git Repository Hygiene
- [x] `git check-ignore -v .env.docker` confirms `.env.docker` is ignored (`.gitignore:8`).
- [x] `git check-ignore -v backups/sample.dump` and `/docs/qa/evidence/phase3d/ucddb_window_level_audit.csv` confirm backup dumps and UCDDB subject-level CSV exclusions are active (`.gitignore:23`, `.gitignore:28`).
- [x] Phase 4.2B–4.6 code, Docker, QA, evidence, and migration completion report reviewed, committed (`63c0b30c..21593a85` + `e7272fec`), pushed to `origin/stage4` & `team/stage4`, and integrated into `origin/main` (`c4942a69`).
- [ ] `git status --short` clean before publishing remaining post-migration team-structure, checklist, status, and Phase 4.6 audit/reconciliation documentation updates *(currently modified/untracked locally above `e7272fec` awaiting commit/push)*.

## 4. Docker Image & Container Health
- [ ] `.\scripts\docker\start.ps1` (or `start.sh`) launches cleanly on target demo/teammate workstation *(Workstation 1 verified; teammates & pre-demo run pending)*.
- [ ] `.\scripts\docker\status.ps1` shows `postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend` all `running` and `healthy` *(Workstation 1 verified; teammates & pre-demo run pending)*.
- [ ] `.\scripts\docker\doctor.ps1` exits `0` with only `127.0.0.1:8088` exposed on the host *(Workstation 1 verified; teammates & pre-demo run pending)*.

## 5. Database Schema & Persistence
- [ ] Flyway `V1`–`V8` reports all 8 migrations applied cleanly (`flyway_schema_history`) on target workstation *(Workstation 1 verified `8/8`; teammates & pre-demo run pending)*.
- [ ] `PGDATA` resides inside `/var/lib/postgresql/19/docker` backed by persistent named volume `somnisense_postgres_data` *(configured in `compose.yaml`; Workstation 1 verified)*.
- [ ] Persistence verified across `.\scripts\docker\stop.ps1` -> `.\scripts\docker\start.ps1 -NoBuild` (never `down -v`) on target workstation *(Workstation 1 Phase 4.3A/4.5 PASS; teammates pending)*.

## 6. Authentication, CSRF & RBAC
- [ ] Protected API (`401`), CSRF (`403` missing `X-XSRF-TOKEN`), `/login` guard, and `ADMIN`/`OPERATOR` RBAC verified on target workstation *(Workstation 1 Phase 4.5 E2E PASS; teammates pending)*.

## 7. Live Monitoring, Simulator & AI Verification
- [ ] `AI_READY` reports frozen `phase7_model_c:1.0.0`, SQE `phase3b_sqe:1.0.1`, all simulator scenarios stream cleanly, and Light/Dark UI renders without console errors on target workstation *(Workstation 1 Phase 4.5 E2E & 10-min stability PASS; teammates pending)*.

## 8. Backup & Isolated Restore Readiness
- [ ] Fresh pre-demo `.dump` snapshot created with `.\scripts\docker\backup.ps1` (or `backup.sh`) within pre-demo prep window and verified via `pg_restore --list` / isolated restore path *(Phase 4.4 restore tested; pre-demo snapshot required before presentation)*.

## 9. Demonstration Preparation
- [ ] Incognito browser session verified against `http://127.0.0.1:8088` within 15 minutes of demo start *(pending live demo)*.
- [ ] [`SOMNISENSE_DEMONSTRATION_RUNBOOK.md`](SOMNISENSE_DEMONSTRATION_RUNBOOK.md) & 5-member presentation script rehearsed end-to-end by all 5 confirmed team members *(pending rehearsal)*.
- [ ] Safe recovery commands (`status.ps1`, `logs.ps1`, `stop.ps1`, `start.ps1 -NoBuild`) staged in a secondary terminal *(pending live demo)*.

## 10. Academic Submission & Honest Disclosure
- [x] Limitations documented transparently (SHHS training provenance, synthetic simulator signals, UCDDB exploratory pilot caveat, pending MESA confirmatory access, non-clinical research scope, uncalibrated `ECE=8.03%`).
- [x] Frozen Model C `phase7_model_c:1.0.0` artifacts, SQE `phase3b_sqe:1.0.1`, Flyway `V1`–`V8`, and `SomniSense` read-only reference directory remain intact (`0` unintended edits verified in repository audit).
- [x] Phase 4.4–4.6 QA reports and sanitized evidence exist under `docs/qa/phase4_4/`, `docs/qa/phase4_5/`, and [`docs/qa/phase4_6/`](../qa/phase4_6/SOMNISENSE_PHASE_4_6_FINAL_ACCEPTANCE_REPORT.md).

## 11. Phase 4.6 Team Onboarding, Git Sync & Attribution Gates
- [ ] Local administrator password on Workstation 1 manually rotated via `POST /api/v1/auth/password` (`P45-SEC-01` — **OPEN human action**).
- [x] Project Lead Git identity (`Debjit Ghosh`, masked `lordsins000` noreply email) configured locally and verified across all post-`63c0b30c` commits (`7/7` Stage 4 commits + `main` merge commits `4ae582a3` and `c4942a69`).
- [x] Dual-repository ownership migration executed onto primary `origin` (`lordsins000/SomniSense-Minor-Project-Final`, `main` @ `c4942a69`, `stage4` @ `e7272fec`) and synced to secondary `team/stage4` (`AritraDas2003/SomniSense` @ `e7272fec`) preserving `team/main` (`fab7d3da`) and historical Git authorship unchanged.
- [ ] Post-migration documentation reconciliation updates committed, pushed to `origin/stage4` & `team/stage4`, and merged into `origin/main` *(awaiting Project Lead publication)*.
- [ ] `AritraDas2003` accepts GitHub collaborator invitation `347429382` on `lordsins000/SomniSense-Minor-Project-Final` and all 4 teammates (`Aritra Das`, `Anurag Roy`, `Diya Laha`, `Koninika Biswas`) complete independent `setup` + `start` + Exercises 1–10 in [`TEAM_HANDOVER_GUIDE.md`](TEAM_HANDOVER_GUIDE.md#teammate-onboarding-status-tracker) *(`Debjit Ghosh` Workstation 1 verified)*.
- [ ] Root [`README.md`](../../README.md), responsibility matrix, and feature-freeze prerequisites reviewed and explicitly approved by all 5 confirmed team members prior to Phase 4.7.
