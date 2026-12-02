#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

PROJECT="omniboard-smoke-$(python3 -I -c 'import secrets; print(secrets.token_hex(4))')"
readonly PROJECT
WORK_DIR=$(mktemp -d)
readonly WORK_DIR
readonly VARS_FILE="$WORK_DIR/compose.vars"

cleanup() {
  local status=$?
  docker compose -p "$PROJECT" --env-file "$VARS_FILE" --profile app down --volumes --remove-orphans \
    >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
  exit "$status"
}
trap cleanup EXIT

API_PORT_VALUE=$(free_port)
WORKSPACE_PORT_VALUE=$(free_port)
ADMIN_PORT_VALUE=$(free_port)
DB_PASSWORD="smoke-$(python3 -I -c 'import secrets; print(secrets.token_hex(8))')"
readonly API_PORT_VALUE WORKSPACE_PORT_VALUE ADMIN_PORT_VALUE DB_PASSWORD

cat >"$VARS_FILE" <<EOF
POSTGRES_PASSWORD=$DB_PASSWORD
REDIS_PASSWORD=$DB_PASSWORD
POSTGRES_PORT=$(free_port)
REDIS_PORT=$(free_port)
COMPOSE_DATABASE_URL=postgresql://omniboard:$DB_PASSWORD@postgres:5432/omniboard
COMPOSE_REDIS_URL=redis://:$DB_PASSWORD@redis:6379
JWT_ACCESS_SECRET=$(python3 -I -c 'import secrets; print(secrets.token_hex(32))')
API_PUBLIC_ORIGIN=http://127.0.0.1:$API_PORT_VALUE
AUTH_ALLOWED_ORIGINS=http://127.0.0.1:$WORKSPACE_PORT_VALUE,http://127.0.0.1:$ADMIN_PORT_VALUE
VITE_API_ORIGIN=http://127.0.0.1:$API_PORT_VALUE
API_PORT=$API_PORT_VALUE
WORKSPACE_PORT=$WORKSPACE_PORT_VALUE
ADMIN_PORT=$ADMIN_PORT_VALUE
EOF

compose() { docker compose -p "$PROJECT" --env-file "$VARS_FILE" "$@"; }

check_services_without_profile() {
  local services
  services=$(compose config --services | sort | tr '\n' ' ')
  expect_eq "без профиля app: только postgres и redis" "$services" "postgres redis "
}

check_profile_services() {
  local services
  services=$(compose --profile app config --services | sort | tr '\n' ' ')
  expect_eq "профиль app: все сервисы" "$services" "admin api migrate postgres redis workspace "
}

check_ports_loopback() {
  local bad
  bad=$(compose --profile app config --format json | python3 -I -c '
import json, sys
config = json.load(sys.stdin)
bad = [
    name + ":" + str(port.get("published"))
    for name, service in config["services"].items()
    for port in service.get("ports", [])
    if port.get("host_ip") != "127.0.0.1"
]
print(" ".join(bad))
')
  expect_eq "все порты привязаны к 127.0.0.1" "$bad" ""
}

check_password_required() {
  local output status=0
  grep -v '^POSTGRES_PASSWORD=' "$VARS_FILE" >"$WORK_DIR/no-password.vars"
  output=$(docker compose -p "$PROJECT" --env-file "$WORK_DIR/no-password.vars" config 2>&1) || status=$?
  [ "$status" -ne 0 ] || fail "compose config принял пустой POSTGRES_PASSWORD"
  expect_contains "без пароля compose называет POSTGRES_PASSWORD" "$output" "POSTGRES_PASSWORD"
}

check_app_up() {
  compose --profile app up --detach --build --wait --wait-timeout 300 ||
    {
      compose --profile app logs --tail 40 >&2 || true
      fail "docker compose up --wait завершился с ошибкой"
    }
  pass "docker compose --profile app up --wait"
}

check_endpoints() {
  local api="http://127.0.0.1:$API_PORT_VALUE"
  local workspace="http://127.0.0.1:$WORKSPACE_PORT_VALUE"
  local admin="http://127.0.0.1:$ADMIN_PORT_VALUE"
  expect_eq "api: GET /health" "$(http_code "$api/health")" 200
  expect_eq "workspace: /" "$(http_code "$workspace/")" 200
  expect_contains "workspace: глубокий маршрут отдаёт index.html" \
    "$(curl --silent --max-time 5 "$workspace/boards/42")" '<div id="root">'
  expect_eq "admin: /" "$(http_code "$admin/")" 200
  expect_contains "admin: глубокий маршрут отдаёт index.html" \
    "$(curl --silent --max-time 5 "$admin/users/42")" '<app-root'
}

check_migrations_completed() {
  local state
  state=$(compose --profile app ps --all --format '{{.Service}} {{.State}} {{.ExitCode}}' | grep '^migrate ')
  expect_eq "migrate завершился с кодом 0" "$state" "migrate exited 0"
}

check_services_without_profile
check_profile_services
check_ports_loopback
check_password_required
check_app_up
check_migrations_completed
check_endpoints
printf 'compose-app: все проверки пройдены\n'
