#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env.docker"
COMPOSE_FILE="${REPO_ROOT}/compose.yaml"
GITIGNORE_FILE="${REPO_ROOT}/.gitignore"

force_regenerate=0
if [[ "${1:-}" == "--force" ]]; then
  force_regenerate=1
fi

command -v docker >/dev/null 2>&1 || {
  echo "[setup] Error: Docker CLI not found in PATH. Install Docker Engine or Docker Desktop first." >&2
  exit 1
}

docker info --format '{{.ServerVersion}}' >/dev/null 2>&1 || {
  echo "[setup] Error: Docker daemon is not running or unreachable." >&2
  exit 1
}

docker compose version >/dev/null 2>&1 || {
  echo "[setup] Error: Docker Compose plugin ('docker compose') is not available." >&2
  exit 1
}

if [[ -f "${GITIGNORE_FILE}" ]] && ! grep -Eq '^[[:space:]]*\.env\.docker[[:space:]]*$' "${GITIGNORE_FILE}"; then
  echo "[setup] Error: .env.docker must be present in .gitignore before generating secrets." >&2
  exit 1
fi

gen_hex() {
  local bytes="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "${bytes}"
  else
    LC_ALL=C od -An -tx1 -N "${bytes}" /dev/urandom | tr -d ' \n'
    echo ""
  fi
}

gen_admin_pw() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -base64 24 | tr -d '/+=' | head -c 20
  else
    LC_ALL=C tr -dc 'A-Za-z0-9@#%^&*' < /dev/urandom | head -c 20 || true
  fi
}

created_new=0
if [[ ! -f "${ENV_FILE}" || "${force_regenerate}" -eq 1 ]]; then
  existing_vol="$(docker volume ls -q --filter 'name=somnisense_postgres_data' 2>/dev/null || true)"
  if [[ -n "${existing_vol}" && "${force_regenerate}" -eq 0 ]]; then
    echo "[setup] Error: Existing PostgreSQL volume '${existing_vol}' found while .env.docker is missing." >&2
    echo "[setup] Restore your original .env.docker or remove unused volumes manually before creating new DB credentials." >&2
    exit 1
  fi

  db_pass="$(gen_hex 24)"
  admin_pass="$(gen_admin_pw)"
  ingest_key="$(gen_hex 32)"
  ai_key="$(gen_hex 32)"
  sim_key="$(gen_hex 32)"

  umask 077
  cat > "${ENV_FILE}" <<EOF
# Generated locally by scripts/docker/setup.sh on $(date -u +"%Y-%m-%dT%H:%M:%SZ")
# Keep private and never commit to Git.
COMPOSE_PROJECT_NAME=somnisense
APP_BIND_ADDRESS=127.0.0.1
APP_PORT=8088
POSTGRES_DB=somnisense_db
POSTGRES_USER=postgres
POSTGRES_PASSWORD=${db_pass}
SOMNISENSE_ADMIN_USERNAME=admin
SOMNISENSE_ADMIN_EMAIL=admin@somnisense.local
SOMNISENSE_ADMIN_PASSWORD=${admin_pass}
CORS_ALLOWED_ORIGINS=http://localhost:8088,http://127.0.0.1:8088,http://localhost:5173,http://127.0.0.1:5173
INGESTION_API_KEY=${ingest_key}
AI_SERVICE_API_KEY=${ai_key}
SIM_WORKER_INTERNAL_KEY=${sim_key}
EOF
  created_new=1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

for key in POSTGRES_DB POSTGRES_USER POSTGRES_PASSWORD SOMNISENSE_ADMIN_USERNAME SOMNISENSE_ADMIN_EMAIL SOMNISENSE_ADMIN_PASSWORD INGESTION_API_KEY AI_SERVICE_API_KEY SIM_WORKER_INTERNAL_KEY; do
  if [[ -z "${!key:-}" ]]; then
    echo "[setup] Error: Missing required key '${key}' in .env.docker." >&2
    exit 1
  fi
done

for key in INGESTION_API_KEY AI_SERVICE_API_KEY SIM_WORKER_INTERNAL_KEY; do
  val="${!key}"
  if (( ${#val} < 32 )); then
    echo "[setup] Error: '${key}' must be at least 32 characters." >&2
    exit 1
  fi
done

docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" config --quiet

echo "[setup] .env.docker and compose.yaml validated successfully."
if [[ "${created_new}" -eq 1 ]]; then
  echo ""
  echo "Initial SOMNISENSE administrator credentials (printed once):"
  echo "  URL:      http://localhost:${APP_PORT:-8088}"
  echo "  Username: ${SOMNISENSE_ADMIN_USERNAME}"
  echo "  Password: ${SOMNISENSE_ADMIN_PASSWORD}"
  echo "  Note: Bootstrap applies only while the database users table is empty."
fi
