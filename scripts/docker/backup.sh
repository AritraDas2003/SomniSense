#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env.docker"
COMPOSE_FILE="${REPO_ROOT}/compose.yaml"
BACKUP_DIR="${1:-${REPO_ROOT}/backups}"

[[ -f "${ENV_FILE}" ]] || { echo "[backup] Error: Missing ${ENV_FILE}." >&2; exit 1; }

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

PG_USER="${POSTGRES_USER:-postgres}"
PG_DB="${POSTGRES_DB:-somnisense_db}"

docker info --format '{{.ServerVersion}}' >/dev/null 2>&1 || { echo "[backup] Error: Docker unreachable." >&2; exit 1; }

pg_cid="$(docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" ps -q postgres 2>/dev/null || true)"
[[ -n "${pg_cid}" ]] || { echo "[backup] Error: PostgreSQL container is not running." >&2; exit 1; }
pg_health="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${pg_cid}")"
[[ "${pg_health}" == "healthy" ]] || { echo "[backup] Error: PostgreSQL health is '${pg_health}'." >&2; exit 1; }

docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres pg_isready -U "${PG_USER}" -d "${PG_DB}" >/dev/null

mkdir -p "${BACKUP_DIR}"
umask 077
stamp="$(date +%Y%m%d_%H%M%S)"
backup_file="${BACKUP_DIR}/${PG_DB}_${stamp}.dump"
[[ ! -e "${backup_file}" ]] || { echo "[backup] Error: Refusing to overwrite ${backup_file}." >&2; exit 1; }

echo "[backup] Creating PostgreSQL custom-format backup for '${PG_DB}'..."
if ! docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres pg_dump -U "${PG_USER}" -d "${PG_DB}" -Fc > "${backup_file}"; then
  rm -f "${backup_file}"
  echo "[backup] Error: pg_dump failed." >&2
  exit 1
fi

toc_count="$(docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" exec -T postgres pg_restore --list < "${backup_file}" | grep -vc '^;' || true)"
if [[ "${toc_count}" -le 0 ]]; then
  echo "[backup] Error: pg_restore --list verification returned zero objects." >&2
  exit 1
fi

size_bytes="$(wc -c < "${backup_file}")"
echo "[backup] Verified archive successfully:"
echo "  File:      ${backup_file}"
echo "  Size:      ${size_bytes} bytes"
echo "  TOC Items: ${toc_count}"
