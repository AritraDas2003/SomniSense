#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env.docker"
COMPOSE_FILE="${REPO_ROOT}/compose.yaml"

if [[ -f "${ENV_FILE}" ]]; then
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" down
else
  docker compose -f "${COMPOSE_FILE}" down
fi

echo "[stop] Containers stopped cleanly. Persistent database volume was preserved."
