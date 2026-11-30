# SOMNISENSE — Provisional Academic Release Candidate Manifest

**Release Candidate Identifier:** `SOMNISENSE-MCA-RC1` *(documentation & verification label only; not a Git tag or public distribution)*  
**Project Name:** SOMNISENSE  
**Audit & Preparation Date:** 2026-11-30  
**Target Usage:** Local Academic Development, MCA Evaluation & Synthetic Demonstrations  

---

## 1. Source Control & Workspace State

| Field | Verified Value |
|---|---|
| **Git Branch** | `stage4/continuous-monitoring-simulator` |
| **Base Commit HEAD** | `63c0b30c876ede8d7e0c610d5bd92ecbad4d16b5` |
| **Uncommitted Work Disclosure** | Phase 4.2B frontend integration, Phase 4.3/4.3A Dockerisation, Phase 4.4 handover runbooks, and Phase 4.5 QA evidence exist as uncommitted workspace modifications/untracked files above `HEAD`. The remote `origin` GitHub branch does **not** contain these local changes until reviewed, committed, and pushed manually by the repository maintainer. |

---

## 2. Container Platform & Verified Runtime Images

- **Docker Engine:** `29.9.3` (`linux/amd64`, `overlayfs`)
- **Docker Compose:** `v5.7.1`
- **Docker Desktop:** `4.100.1` (WSL2 backend)

| Service | Image Tag | Verified Image ID (`docker compose images`) | Exposed Ports |
|---|---|---|---|
| `postgres` | `postgres:19.0-alpine3.23` | `sha256:40ad7e457013448b5522c6c5d30dccb8248959c41adc0e56c1785be4293bbd67` | Internal `5432/tcp` only |
| `backend` | `somnisense-backend:latest` | `sha256:aadee0eba0d51438ae2079cd900d0220d3aee825afc9ce7173dbb71febd5bf63` | Internal `8080/tcp` only |
| `ai-service` | `somnisense-ai-service:latest` | `sha256:e17aa7ad49acc7893fdca51d08eb518223c779f7d04c6b75a21b2fc8085adb8c` | Internal `8090/tcp` only |
| `simulator-worker` | `somnisense-simulator-worker:latest` | `sha256:44491b1741767de99db6b2f5e4aa1ab7e0e278c61250f7b0b31a34c12c1fe3da` | Internal `8095/tcp` only |
| `frontend` | `somnisense-frontend:latest` | `sha256:9e4f42de071e780cd47befef869505edb09c5bbda471240237d5b1d574b25cc3` | Host `127.0.0.1:8088 -> 8080/tcp` |

---

## 3. Application, AI Model & Schema Specifications

- **Architecture:** 5-container Compose stack (`Nginx/React 19 SPA` -> `Spring Boot 4.2.0 / Temurin 21` -> `PostgreSQL 19.0` on volume `somnisense_postgres_data:/var/lib/postgresql`, `FastAPI AI Sidecar`, `FastAPI Simulator Worker` with `databaseAccess=false`).
- **Frozen Model Version:** `phase7_model_c:1.0.0` (`LogisticRegressionPipeline`, decision threshold `0.50`, `16` features).
- **Sensor Quality Engine:** Active `phase3b_sqe:1.0.1`, legacy parity `phase3b_sqe:1.0.0`.
- **Database Migrations:** Flyway `V1`–`V8` (`V1__baseline.sql` through `V8__phase3c_sensor_quality_metadata.sql`), all `8/8` applied cleanly (`success=t`), Hibernate `ddl-auto=validate`, `clean-disabled=true`.

### Frozen Model C Artifact Hashes (Verified Equal on Host & Inside `somnisense-ai-service-1`)

| Artifact (`ai-service/artifacts/model_c/`) | SHA-256 Digest |
|---|---|
| `feature_schema.json` | `c4d1b2e26a15569cef6328d8e4d06f5dc5677f0d8b74f709f30c104715d472f7` |
| `inference.py` | `eeae1f80aff0cc477398cd7b1a3d9be3c7e5d2b4c8ee775e1edd284bd87928bb` |
| `model_c_pipeline.joblib` | `faef00b08c6406bb0277c6ca05f15239acfc8365561d9c9a07eba3554939a6ca` |
| `model_manifest.json` | `14d63230374df51179bfd7694b70d4c9b19226311d7d57d7a2d006d9f2481418` |
| `model_metadata.json` | `02304cc6c5fa958d818bf899ab067c74d01c7d1a97580c63baf2ab669cf5a714` |

---

## 4. Phase 4.5 Verification Evidence Summary

- **Automated Source Suites:**
  - Backend (isolated ephemeral PG 19): **`222 / 222` passed** (`37` suites, `65.999 s`)
  - AI Service: **`22 / 22` passed** (`4.28 s`)
  - Simulator Worker: **`10 / 10` passed** (`4.96 s`)
  - Phase 3D Pipelines: **`10 / 10` passed** (`2.45 s`)
  - Phase 3E Adapter & Replay: **`3 / 3` passed** (`0.20 s`)
  - Frontend Vitest / ESLint / Build: **`15 / 15` passed**, **`0` lint errors**, `vite build` **`1.02 s`**
- **API Contracts & Docker Security:** `0` contract defects across Frontend/Backend/AI/Simulator/PG19; internal ports closed on host (`8090`, `8095` unreachable; `postgres`/`backend` unpublished); Nginx `/internal/` returns `404`; non-root app containers; `no-new-privileges` & `cap_drop: ALL`.
- **Docker Full-Stack E2E & Multi-Viewport Browser Regression (`http://localhost:8088`):** `401` unauth, `403` missing CSRF, `ADMIN` vs `OPERATOR` RBAC + deactivation revocation (`401`), live UI patient/device creation -> session -> `severe_osa` simulator -> PostgreSQL persistence -> Model C + SQE `phase3b_sqe:1.0.1` UI render -> clean `End monitoring` -> `0` post-end poll calls -> logout redirect; Desktop (`1440×900`), Tablet (`820×1180`), Mobile (`390×844`) zero document overflow, light/dark themes clean, `0` console/page/5xx errors.
- **Controlled 10-Minute Stability Test:** `609.84 s` duration, `124` poll requests, `0` HTTP 5xx, `0` container restarts, `619` readings & `56` predictions persisted (`TRUSTWORTHY`), total stack memory `~832 MiB`, direct IPv4 `/api/v1/health` latency `2.75–50.07 ms` (median `16.0 ms`).
- **Backup & Database Integrity:** Pre-test online archive `backups/somnisense_db_20261130_160809.dump` (`44,738` bytes, `85` TOC items verified by `pg_restore --list`); Phase 4.4 isolated temporary DB restore proven; post-test live DB (`users=6, patients=5, sessions=4, readings=890, predictions=66, flyway_ok=8`), original `PT-UBAPY9YJ` (`66` readings) preserved intact.
- **Security Findings & Outstanding Human Action:**
  - Zero secret leaks detected across docs, scripts, evidence, images, or browser payloads.
  - **Open Action Item:** Initial bootstrap admin password rotation remains **unverified** in PostgreSQL `audit_logs` (`0` password-change events recorded) and must be rotated by the operator via `POST /api/v1/auth/password`.
- **Known Scientific & Operational Limitations:** Non-clinical synthetic prototype only; Model C trained/tested on SHHS `v0.21.0`; exploratory UCDDB shift remains non-confirmatory; MESA confirmatory evaluation awaits dataset access approval; Dockerfile base images pin version tags rather than `@sha256` digests; Windows `localhost` resolution pays a `~2,000 ms` `[::1]` fallback delay unless `127.0.0.1:8088` is used directly.
