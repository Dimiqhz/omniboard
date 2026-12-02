#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
readonly REPO_ROOT

readonly HEALTHY_TIMEOUT_SECONDS=120

readonly SMOKE_TAG=smoke
readonly API_IMAGE="omniboard/api:$SMOKE_TAG"
readonly MIGRATE_IMAGE="omniboard/api-migrate:$SMOKE_TAG"
readonly WORKSPACE_IMAGE="omniboard/workspace:$SMOKE_TAG"
readonly ADMIN_IMAGE="omniboard/admin:$SMOKE_TAG"

pass() { printf 'ok   %s\n' "$*"; }
fail() { printf 'FAIL %s\n' "$*" >&2; exit 1; }

expect_eq() {
  [ "$2" = "$3" ] || fail "$1: ожидалось '$3', получено '$2'"
  pass "$1"
}

expect_contains() {
  case "$2" in
    *"$3"*) pass "$1" ;;
    *) fail "$1: в ответе нет '$3'" ;;
  esac
}

expect_not_contains() {
  case "$2" in
    *"$3"*) fail "$1: в ответе есть '$3'" ;;
    *) pass "$1" ;;
  esac
}

free_port() {
  python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'
}

http_code() {
  curl --silent --output /dev/null --write-out '%{http_code}' --max-time 5 "$@"
}

wait_healthy() {
  local container=$1 status="" waited=0
  while [ "$waited" -lt "$HEALTHY_TIMEOUT_SECONDS" ]; do
    status=$(docker inspect --format '{{.State.Health.Status}}' "$container")
    [ "$status" = healthy ] && { pass "$container healthy"; return 0; }
    [ "$status" = unhealthy ] && break
    sleep 2
    waited=$((waited + 2))
  done
  docker logs --tail 40 "$container" >&2 || true
  fail "$container не стал healthy (статус: $status)"
}
