#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env.docker"
COMPOSE_FILE="${REPO_ROOT}/compose.yaml"

"${SCRIPT_DIR}/setup.sh"

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

app_port="${APP_PORT:-8088}"
bind_addr="${APP_BIND_ADDRESS:-127.0.0.1}"

build_flag="--build"
if [[ "${1:-}" == "--no-build" ]]; then
  build_flag=""
fi

echo "[start] Launching SOMNISENSE containers..."
if [[ -n "${build_flag}" ]]; then
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d --build
else
  docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" up -d
fi

echo "[start] Waiting for all 5 services to report healthy..."
deadline=$((SECONDS + 180))
services=(postgres ai-service simulator-worker backend frontend)
while [[ "${SECONDS}" -lt "${deadline}" ]]; do
  all_healthy=1
  for svc in "${services[@]}"; do
    cid="$(docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" ps -q "${svc}" 2>/dev/null || true)"
    if [[ -z "${cid}" ]]; then
      all_healthy=0
      break
    fi
    state="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${cid}" 2>/dev/null || true)"
    if [[ "${state}" != "healthy" ]]; then
      all_healthy=0
      break
    fi
  done
  if [[ "${all_healthy}" -eq 1 ]]; then
    break
  fi
  sleep 2
done

for svc in "${services[@]}"; do
  cid="$(docker compose -f "${COMPOSE_FILE}" --env-file "${ENV_FILE}" ps -q "${svc}")"
  state="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${cid}")"
  if [[ "${state}" != "healthy" ]]; then
    echo "[start] Error: Service '${svc}' state is '${state}'." >&2
    exit 1
  fi
  echo "[health] ${svc} => ${state}"
done

if command -v curl >/dev/null 2>&1; then
  curl -fsS "http://localhost:${app_port}/healthz" >/dev/null
  curl -fsS "http://localhost:${app_port}/api/v1/health" | grep -q '"UP"'
  echo "[health] Public endpoints verified (/healthz and /api/v1/health)."
fi

echo ""
echo "SOMNISENSE is ready at: http://localhost:${app_port} (bound to ${bind_addr}:${app_port})"
echo "Stop safely without deleting DB volume: ./scripts/docker/stop.sh"
