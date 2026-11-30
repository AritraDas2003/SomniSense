# SOMNISENSE Phase 4.5 — Post-Shutdown Environment Recovery Report

**Audit Date:** 2026-11-30  
**Branch:** `stage4/continuous-monitoring-simulator`  
**Base HEAD:** `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` (plus preserved uncommitted Phase 4.2B–4.4 local changes: `85` Git status entries)  
**Gate A Verdict:** **PASS**

---

## 1. Post-Shutdown Workstation & Docker State Inspection

Executed non-destructively after workstation reboot prior to any testing:

| Check Item | Observed Result |
|---|---|
| Docker Context & Runtime | `desktop-linux` (`Docker Client=29.9.3`, `Server=29.9.3`, `OS=linux/amd64`, `Compose=v5.7.1`) |
| Docker Engine Allocation | `overlayfs`, `24` vCPUs, `12,346,937,344` bytes (~11.5 GiB WSL2 RAM) |
| Host Capacity | Drive `C:` `126.14 GB` free (`174.53 GB` used); Visible RAM `23.64 GB` (`7 GB` free before tests) |
| Containers on Boot | All 5 containers recovered automatically: `Up 2 minutes (healthy)`, `restarts=0` (no restart or rebuild needed) |
| Network & Volume | `somnisense_somnisense-net` (`bridge`), `somnisense_postgres_data` (`local`, `/var/lib/docker/volumes/somnisense_postgres_data/_data`) |

Container Image Inventory observed via `docker compose images --format json`:

| Service | Repository & Tag | Image ID |
|---|---|---|
| `postgres` | `postgres:19.0-alpine3.23` | `sha256:40ad7e457013448b5522c6c5d30dccb8248959c41adc0e56c1785be4293bbd67` |
| `backend` | `somnisense-backend:latest` | `sha256:aadee0eba0d51438ae2079cd900d0220d3aee825afc9ce7173dbb71febd5bf63` |
| `ai-service` | `somnisense-ai-service:latest` | `sha256:e17aa7ad49acc7893fdca51d08eb518223c779f7d04c6b75a21b2fc8085adb8c` |
| `simulator-worker` | `somnisense-simulator-worker:latest` | `sha256:44491b1741767de99db6b2f5e4aa1ab7e0e278c61250f7b0b31a34c12c1fe3da` |
| `frontend` | `somnisense-frontend:latest` | `sha256:9e4f42de071e780cd47befef869505edb09c5bbda471240237d5b1d574b25cc3` |

---

## 2. Diagnostic Health, Readiness & Baseline DB Verification

Evidence stored in [`recovery_doctor.txt`](../evidence/phase4_5/recovery_doctor.txt):

- [`scripts/docker/doctor.ps1`](../../../scripts/docker/doctor.ps1): Exited **`0`**.
- HTTP endpoints: `http://localhost:8088/healthz` -> `200`, `http://localhost:8088/api/v1/health` -> `UP`.
- Internal AI sidecar `/internal/ai/ready`: `status=READY`, `modelVersion=phase7_model_c:1.0.0`, `authConfigured=true`.
- Internal Simulator `/internal/sim/ready`: `status=READY`, `activeRuns=0`, `databaseAccess=false`.
- PostgreSQL `19.0` accepting connections (`pg_isready` passing); Flyway schema history `V1`–`V8` all `success=t`.
- **Pre-Test Baseline DB Counts:** `users=2`, `patients=1` (`PT-UBAPY9YJ`), `monitoring_sessions=1` (`SES-20261129-LS8LH9`), `sensor_readings=66`, `predictions=1`, `flyway_ok=8`.

---

## 3. Pre-Test Safety Backup (Workstream J Baseline)

Executed [`scripts/docker/backup.ps1`](../../../scripts/docker/backup.ps1) prior to running stateful E2E or stability tests ([`pretest_backup.txt`](../evidence/phase4_5/pretest_backup.txt)):

- **Archive:** `backups/somnisense_db_20261130_160809.dump` (`44,738` bytes)
- **`pg_restore --list` Verification:** Exit code `0`, **`85` TOC items** verified cleanly without stopping containers.
