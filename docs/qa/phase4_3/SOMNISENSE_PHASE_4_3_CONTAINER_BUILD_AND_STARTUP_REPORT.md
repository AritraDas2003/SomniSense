# SOMNISENSE — Phase 4.3 Container Build & Startup Verification Report

**Date:** 2026-11-29  
**Host OS:** Microsoft Windows 11 Home Single Language (`AMD64`, ~140 GB free disk, ~24 GB RAM)  
**Host Ports `8080`, `8088`, `5432`:** Confirmed free at preflight

---

## 1. Docker Host Availability Finding

Preflight inspection established that **Docker CLI, Docker Engine, and Docker Desktop are not installed on this workstation**:
- `docker version` -> `CommandNotFoundException` (`docker` not recognized)
- Checked paths (`C:\Program Files\Docker\Docker\resources\bin\docker.exe`, `C:\ProgramData\DockerDesktop\version-bin\docker.exe`, `%LOCALAPPDATA%\Programs\Docker\Docker\resources\bin\docker.exe`) -> all `False`
- `Get-Service *docker*` -> none present
- Compliance with Workstream A: Docker Desktop was **not** auto-installed; all required artifacts were built and statically validated, and container image builds/startup/live Compose E2E are explicitly recorded as **NOT EXECUTED**.

---

## 2. Static & Syntax Validation Executed on Phase 4.3 Deliverables

| Validation Check | Scope | Result |
| --- | --- | --- |
| **PowerShell Script AST Parse** | `setup.ps1`, `start.ps1`, `stop.ps1`, `status.ps1`, `logs.ps1`, `health-check.ps1` | **6 / 6 PASSED** (`0` parse errors via `[System.Management.Automation.Language.Parser]::ParseFile`) |
| **Bash Script LF + `bash -n`** | `setup.sh`, `start.sh`, `stop.sh` via Git Bash (`C:\Program Files\Git\bin\bash.exe`) | **3 / 3 PASSED** (LF line endings enforced; caught & fixed an initial `${#!key}` substitution issue before final `OK`) |
| **Git Ignore Enforcement** | `git check-ignore -v .env.docker` | **PASSED** (exit `0`, matched `.gitignore:8:.env.docker`) |
| **Docker Hub Base Tag Resolution** | Queried Docker Hub v2 API (`postgres:19.0-alpine3.23`, `eclipse-temurin:21-*-alpine`, `python:3.14-slim-trixie`, `node:24-alpine`, `nginxinc/nginx-unprivileged:1.28-alpine`) | **6 / 6 PASSED** (multi-arch `amd64` + `arm64` digests confirmed) |
| **Health Probe & Property Cross-Check** | Cross-referenced `compose.yaml` env vars and `HEALTHCHECK` URLs against `application.properties`, `HealthController.java`, `ai-service/app/main.py`, `simulator-worker/app/main.py` | **PASSED** (`100%` exact property & endpoint match) |

---

## 3. Container Build & Runtime Gates — Explicit `NOT EXECUTED` Register

Because Docker Engine is unavailable on this host, the following Workstream J / Acceptance Gates were **NOT EXECUTED** and must be run first on any teammate/CI machine with Docker Desktop / Docker Engine installed:

| Gate ID | Description | Status | Command to Execute on Docker-Enabled Host |
| --- | --- | --- | --- |
| J1 | `docker compose --env-file .env.docker config --quiet` | **NOT EXECUTED** | `.\scripts\docker\setup.ps1` (or `./scripts/docker/setup.sh`) |
| J2 | Multi-stage image builds (`postgres`, `ai-service`, `simulator-worker`, `backend`, `frontend`) | **NOT EXECUTED** | `docker compose --env-file .env.docker build` |
| J3 | Stack startup & all 5 `healthy` container states | **NOT EXECUTED** | `.\scripts\docker\start.ps1` (or `./scripts/docker/start.sh`) |
| J4 | Public Nginx `:8088` `/healthz` + `/api/v1/health` + auth/CSRF/RBAC via container | **NOT EXECUTED** | `.\scripts\docker\health-check.ps1` + Chromium browser walkthrough |
| J5 | Full E2E simulated monitoring + SQE `v1.0.1` inside containers | **NOT EXECUTED** | Create patient -> assign device -> start session & simulator on `http://localhost:8088` |
| J6 | Data persistence across ordinary `docker compose down` -> `up` (`V1`–`V8`) | **NOT EXECUTED** | `.\scripts\docker\stop.ps1` -> `.\scripts\docker\start.ps1 -NoBuild` and verify DB rows |
