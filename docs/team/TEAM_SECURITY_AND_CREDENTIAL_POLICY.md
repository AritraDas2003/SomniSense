# SOMNISENSE — Team Security & Credential Policy

**Scope:** All developers, reviewers, and local Docker Compose deployments of SOMNISENSE  
**Classification:** Academic / Pre-Clinical Research Prototype (Synthetic Data Only)

---

## 1. Core Security Principles

1. **Private Local Secrets Only:** Every developer generates a unique `.env.docker` locally via `./scripts/docker/setup.ps1` (or `./scripts/docker/setup.sh`). Never copy `.env.docker` across machines or share it via chat, email, screenshots, or Git.
2. **Git Exclusion Enforcement:** `.env.docker`, `backups/`, `*.dump`, and `*.sql.gz` are ignored in [`.gitignore`](../../.gitignore). Verify exclusion with `git check-ignore -v .env.docker` before every commit.
3. **Independent Local Databases:** Each workstation maintains its own `somnisense_postgres_data` Docker volume. Never reuse database dumps containing private credentials across external shared hosts.
4. **Least-Exposure Networking:** Only `frontend` exposes a host port (`127.0.0.1:${APP_PORT:-8088}` -> container `8080`). `postgres` (`5432`), `backend` (`8080`), `ai-service` (`8090`), and `simulator-worker` (`8095`) remain strictly on the internal `somnisense_somnisense-net` bridge network.

---

## 2. Internal Service Key Separation

`.env.docker` enforces three distinct 64-character hexadecimal (256-bit) keys:
- `INGESTION_API_KEY`: Authenticates simulator-worker -> backend ingestion (`POST /api/v1/ingestion/readings`).
- `AI_SERVICE_API_KEY`: Authenticates backend -> `ai-service` prediction requests (`POST /internal/ai/predict`).
- `SIM_WORKER_INTERNAL_KEY`: Authenticates backend -> `simulator-worker` lifecycle commands.

Never collapse these into one shared static string.

---

## 3. Initial Admin Bootstrap & Security Notice

- `AdminBootstrap` only seeds `SOMNISENSE_ADMIN_USERNAME`, `SOMNISENSE_ADMIN_EMAIL`, and `SOMNISENSE_ADMIN_PASSWORD` when the PostgreSQL `users` table is empty.
- Changing `.env.docker` after the first bootstrap **does not** overwrite existing user credentials in PostgreSQL.

> [!WARNING]
> **Historical Credential Exposure Remediation (Phase 4.3A):** During an earlier local setup verification log on the primary development workstation, an initial generated admin credential appeared in local setup output. **Mandatory Policy:** Every local installation whose initial password was ever logged, viewed on a shared screen, or potentially exposed MUST rotate that password immediately after first login using Section 4 below. Never document, print, or store plaintext passwords in files, reports, or terminal logs.

---

## 4. Initial Admin Password Rotation Procedure

Backend endpoint verified in [`AuthController.java`](../../backend/src/main/java/com/somnisense/backend/auth/controller/AuthController.java) and [`ChangePasswordRequest.java`](../../backend/src/main/java/com/somnisense/backend/auth/dto/ChangePasswordRequest.java):
- **Endpoint:** `POST /api/v1/auth/password` (`204 No Content` on success; revokes other sessions for the user)
- **Requirements:** Password length `12`–`72` characters (`UserRules.PASSWORD_MIN_LENGTH` = `12`, `PASSWORD_MAX_LENGTH` = `72`), active authenticated cookie session, and valid `X-XSRF-TOKEN` header.

### Example Rotation Flow (Linux/macOS Bash or WSL)
Read your current credentials locally in memory without printing them to stdout:

```bash
# 1. Fetch CSRF token and cookie jar (read-only)
CSRF=$(curl -sS -c /tmp/ss.cookies http://localhost:8088/api/v1/auth/csrf | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

# 2. Authenticate with current password (prompted interactively so shell history never stores it)
read -rsp "Username or email [admin]: " U; U=${U:-admin}; echo
read -rsp "Current password: " CUR_PW; echo
read -rsp "New strong password (12-72 chars): " NEW_PW; echo

curl -sS -b /tmp/ss.cookies -c /tmp/ss.cookies \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $CSRF" \
  -d "{\"login\":\"$U\",\"password\":\"$CUR_PW\"}" \
  http://localhost:8088/api/v1/auth/login >/dev/null

# 3. Refresh CSRF if rotated, then submit password change
CSRF=$(curl -sS -b /tmp/ss.cookies http://localhost:8088/api/v1/auth/csrf | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")
curl -i -sS -b /tmp/ss.cookies \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $CSRF" \
  -d "{\"currentPassword\":\"$CUR_PW\",\"newPassword\":\"$NEW_PW\"}" \
  http://localhost:8088/api/v1/auth/password

unset CUR_PW NEW_PW CSRF
rm -f /tmp/ss.cookies
```

For resetting another staff account as `ADMIN`, use `POST /api/v1/users/{id}/reset-password`.

---

## 5. Role-Based Access Control (RBAC) Account Hygiene

| Role | Operational Scope |
|---|---|
| `ADMIN` | Full staff lifecycle (`GET/POST /api/v1/users`, role changes, deactivate/reactivate, password resets), plus monitoring operations |
| `OPERATOR` | Patient creation/overview, device/session operational monitoring, and AI prediction views within non-admin permissions |

Create dedicated `OPERATOR` accounts for routine monitoring and demonstrations rather than always operating under the primary `ADMIN` user. Deactivate unused demonstration accounts via `POST /api/v1/users/{id}/deactivate`.

---

## 6. Browser Origins & Non-Production Disclaimer

- `CORS_ALLOWED_ORIGINS` defaults to `http://localhost:8088,http://127.0.0.1:8088,http://localhost:5173,http://127.0.0.1:5173`. Before presenting over a closed LAN or stricter environment, remove localhost Vite dev ports (`:5173`).
- **Clinical & Privacy Rule:** **NEVER** upload real patient identifiable data (PII/PHI) or real clinical hospital PSG data into a local developer Docker instance. SOMNISENSE is an academic research and software prototype using **synthetic simulation records only**.
- **Not Production-Hardened for Public Internet:** Do not expose port `8088` on `0.0.0.0` or deploy without external TLS termination, secret management, centralized logging, and formal security/clinical governance.

---

## 7. Incident Response: If `.env.docker` or a Secret Is Accidentally Exposed

1. Remove any staged file from Git immediately (`git rm --cached .env.docker` if tracked) and verify `.gitignore`.
2. Regenerate all compromised internal keys and database passwords cleanly (or run `setup.ps1 -Force` for fresh dev instances where old DB state is discarded; on retained DBs, rotate PostgreSQL password via `ALTER USER` and update `.env.docker` synchronously).
3. Rotate any exposed application account passwords immediately using `POST /api/v1/auth/password` or `POST /api/v1/users/{id}/reset-password`.
4. Scrub compromised values from shell history, terminal scrollback, and local screenshots before sharing workspace artifacts.
