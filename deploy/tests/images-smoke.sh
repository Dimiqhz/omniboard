#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

readonly CLIENT_API_ORIGIN="http://127.0.0.1:3000"

RUN_ID=$(python3 -I -c 'import secrets; print(secrets.token_hex(4))')
readonly RUN_ID
readonly NETWORK="omniboard-smoke-$RUN_ID"
CANARY="canary-$(python3 -I -c 'import secrets; print(secrets.token_hex(12))')"
readonly CANARY
readonly CANARY_FILES=(.env.smoke-canary apps/workspace/.env.smoke-canary services/api/.env.smoke-canary)
readonly CANARY_ENV_FILES=(.env apps/workspace/.env services/api/.env)
readonly DB_PASSWORD="smoke-$(python3 -I -c 'import secrets; print(secrets.token_hex(8))')"

CONTAINERS=()
PLANTED_FILES=()

cleanup() {
  local status=$?
  if [ "${#CONTAINERS[@]}" -gt 0 ]; then
    docker rm -f "${CONTAINERS[@]}" >/dev/null 2>&1 || true
  fi
  docker network rm "$NETWORK" >/dev/null 2>&1 || true
  if [ "${#PLANTED_FILES[@]}" -gt 0 ]; then
    rm -f "${PLANTED_FILES[@]}"
  fi
  exit "$status"
}
trap cleanup EXIT

plant_canary() {
  local path
  for path in "${CANARY_FILES[@]}"; do
    printf 'SECRET=%s\n' "$CANARY" >"$path"
    PLANTED_FILES+=("$path")
  done
  for path in "${CANARY_ENV_FILES[@]}"; do
    [ -e "$path" ] && continue
    printf 'SECRET=%s\n' "$CANARY" >"$path"
    PLANTED_FILES+=("$path")
  done
}

check_build_context_excludes_env() {
  local dir leaked
  dir=$(mktemp -d)
  printf 'FROM scratch\nCOPY . /context\n' | docker build --quiet --file - --output "type=local,dest=$dir" . >/dev/null
  [ -f "$dir/context/apps/workspace/package.json" ] || fail "контекст сборки выгружен без исходников: проверка ничего не доказывает"
  leaked=$(grep -rl -a -- "$CANARY" "$dir" || true)
  rm -rf "$dir"
  expect_eq "контекст сборки без файлов окружения (корень и вложенные каталоги)" "$leaked" ""
}

build_images() {
  docker build --quiet -f services/api/Dockerfile --target api -t "$API_IMAGE" . >/dev/null
  docker build --quiet -f services/api/Dockerfile --target migrate -t "$MIGRATE_IMAGE" . >/dev/null
  docker build --quiet -f apps/workspace/Dockerfile --build-arg "VITE_API_ORIGIN=$CLIENT_API_ORIGIN" \
    -t "$WORKSPACE_IMAGE" . >/dev/null
  docker build --quiet -f apps/admin/Dockerfile -t "$ADMIN_IMAGE" . >/dev/null
  pass "четыре образа собраны"
}

check_not_root() {
  local image=$1 configured uid
  configured=$(docker inspect --format '{{.Config.User}}' "$image")
  [ -n "$configured" ] || fail "$image: Config.User пуст"
  uid=$(docker run --rm --entrypoint id "$image" -u)
  [ "$uid" != 0 ] || fail "$image: процесс запускается от root"
  pass "$image: пользователь $configured (uid $uid)"
}

check_no_canary() {
  local image=$1 container matches
  container=$(docker create "$image")
  matches=$(docker export "$container" | tar -xO 2>/dev/null | grep -c -a -- "$CANARY" || true)
  docker rm "$container" >/dev/null
  expect_eq "$image: канарейки .env в файловой системе образа" "$matches" 0
}

check_api_runtime_surface() {
  docker run --rm --entrypoint sh "$API_IMAGE" -c \
    'test ! -e /app/node_modules/prisma && test ! -e /app/node_modules/@nestjs/cli && test ! -e /app/node_modules/vitest' ||
    fail "$API_IMAGE: в runtime есть dev-зависимости"
  docker run --rm --entrypoint sh "$API_IMAGE" -c \
    'test ! -e /app/node_modules/effect && test ! -e /app/node_modules/@prisma/config && test ! -e /usr/local/lib/node_modules/npm' ||
    fail "$API_IMAGE: в runtime есть цепочка CLI Prisma (effect, @prisma/config) или встроенный npm"
  docker run --rm --entrypoint sh "$API_IMAGE" -c \
    'test ! -e /app/.env && test ! -e /app/services/api/.env' || fail "$API_IMAGE: в образе есть .env"
  docker run --rm --entrypoint node "$API_IMAGE" -e \
    "import('vitest').then(() => process.exit(1), () => process.exit(0))" ||
    fail "$API_IMAGE: vitest импортируется"
  pass "$API_IMAGE: нет dev-зависимостей и .env"
  docker run --rm --entrypoint node "$MIGRATE_IMAGE" /app/node_modules/prisma/build/index.js --version >/dev/null ||
    fail "$MIGRATE_IMAGE: prisma CLI не запускается"
  pass "$MIGRATE_IMAGE: prisma CLI на месте"
  docker run --rm --entrypoint sh "$MIGRATE_IMAGE" -c \
    'test ! -e /app/node_modules/vitest && test ! -e /app/node_modules/@nestjs/cli && test ! -e /app/node_modules/eslint && test ! -e /usr/local/lib/node_modules/npm' ||
    fail "$MIGRATE_IMAGE: в образе миграций есть dev-зависимости или встроенный npm"
  pass "$MIGRATE_IMAGE: без dev-зависимостей и встроенного npm"
}

start_dependencies() {
  local pg_image redis_image
  pg_image=$(awk '/image: postgres/ {print $2}' compose.yaml)
  redis_image=$(awk '/image: redis/ {print $2}' compose.yaml)
  docker network create "$NETWORK" >/dev/null
  docker run -d --name "pg-$RUN_ID" --network "$NETWORK" --network-alias postgres \
    -e POSTGRES_USER=omniboard -e "POSTGRES_PASSWORD=$DB_PASSWORD" -e POSTGRES_DB=omniboard \
    --health-cmd 'pg_isready -U omniboard -d omniboard' --health-interval 2s --health-retries 30 \
    "$pg_image" >/dev/null
  CONTAINERS+=("pg-$RUN_ID")
  docker run -d --name "redis-$RUN_ID" --network "$NETWORK" --network-alias redis \
    -e "REDISCLI_AUTH=$DB_PASSWORD" \
    --health-cmd 'redis-cli ping | grep -q PONG' --health-interval 2s --health-retries 30 \
    "$redis_image" redis-server --requirepass "$DB_PASSWORD" >/dev/null
  CONTAINERS+=("redis-$RUN_ID")
  wait_healthy "pg-$RUN_ID"
  wait_healthy "redis-$RUN_ID"
}

run_migrations() {
  local database_url="postgresql://omniboard:$DB_PASSWORD@postgres:5432/omniboard" pass_number
  for pass_number in 1 2; do
    docker run --rm --network "$NETWORK" --read-only --tmpfs /tmp --tmpfs /home/node --cap-drop ALL \
      -e "DATABASE_URL=$database_url" "$MIGRATE_IMAGE" >/dev/null ||
      fail "$MIGRATE_IMAGE: миграции завершились с ошибкой (прогон $pass_number)"
  done
  pass "$MIGRATE_IMAGE: миграции применены дважды без ошибок"
}

check_api() {
  local name="api-$RUN_ID" port
  docker run -d --name "$name" --network "$NETWORK" --init --read-only --tmpfs /tmp --cap-drop ALL \
    -e "DATABASE_URL=postgresql://omniboard:$DB_PASSWORD@postgres:5432/omniboard" \
    -e "REDIS_URL=redis://:$DB_PASSWORD@redis:6379" \
    -e "JWT_ACCESS_SECRET=$(python3 -I -c 'import secrets; print(secrets.token_hex(32))')" \
    -e "API_PUBLIC_ORIGIN=$CLIENT_API_ORIGIN" -e "AUTH_ALLOWED_ORIGINS=http://127.0.0.1:5173" \
    -p 127.0.0.1::3000 "$API_IMAGE" >/dev/null
  CONTAINERS+=("$name")
  wait_healthy "$name"
  port=$(docker port "$name" 3000/tcp | head -n 1 | sed 's/.*://')
  expect_eq "api: GET /health с хоста" "$(http_code "http://127.0.0.1:$port/health")" 200
}

check_csp_compatible_html() {
  local name=$1 html=$2 inline handlers
  inline=$(printf '%s' "$html" | grep -oiE '<script[^>]*>' | grep -viE '[[:space:]]src=' || true)
  expect_eq "$name: в index.html нет <script> без src" "$inline" ""
  handlers=$(printf '%s' "$html" | grep -oiE '<[a-z][^>]*[[:space:]]on[a-z]+=' || true)
  expect_eq "$name: в index.html нет обработчиков on*=" "$handlers" ""
}

check_client() {
  local name=$1 image=$2 marker=$3 container port base index headers lowered asset
  container="$name-$RUN_ID"
  docker run -d --name "$container" --init --read-only --cap-drop ALL --tmpfs /tmp \
    --tmpfs /etc/nginx/conf.d:uid=101,gid=101 -e "API_ORIGIN=$CLIENT_API_ORIGIN" \
    -p 127.0.0.1::8080 "$image" >/dev/null
  CONTAINERS+=("$container")
  wait_healthy "$container"
  port=$(docker port "$container" 8080/tcp | head -n 1 | sed 's/.*://')
  base="http://127.0.0.1:$port"

  index=$(curl --silent --max-time 5 "$base/")
  expect_contains "$name: / отдаёт index.html" "$index" "$marker"
  expect_contains "$name: глубокий маршрут SPA отдаёт index.html" \
    "$(curl --silent --max-time 5 "$base/boards/42/cards")" "$marker"
  expect_eq "$name: GET /healthz" "$(http_code "$base/healthz")" 200

  headers=$(curl --silent --head --max-time 5 "$base/")
  lowered=${headers,,}
  expect_contains "$name: index.html без кэша" "$lowered" "cache-control: no-cache"
  expect_contains "$name: CSP frame-ancestors" "$lowered" "frame-ancestors 'none'"
  expect_contains "$name: CSP connect-src с адресом API" "$lowered" "connect-src 'self' $CLIENT_API_ORIGIN"
  expect_contains "$name: CSP connect-src с WebSocket API" "$lowered" "connect-src 'self' $CLIENT_API_ORIGIN ${CLIENT_API_ORIGIN/#http/ws};"
  expect_contains "$name: HSTS" "$lowered" "strict-transport-security: max-age=31536000; includesubdomains"
  expect_contains "$name: nosniff" "$lowered" "x-content-type-options: nosniff"
  expect_contains "$name: Referrer-Policy" "$lowered" "referrer-policy:"
  expect_not_contains "$name: версия nginx не раскрыта" "$lowered" "nginx/"

  check_csp_compatible_html "$name" "$index"
  asset=$(printf '%s' "$index" | grep -oE '(src|href)="[^"]+\.(js|css)"' | head -n 1 | sed -E 's/^[a-z]+="//; s/"$//')
  [ -n "$asset" ] || fail "$name: в index.html нет ссылки на хешированный файл"
  asset="/${asset#/}"
  expect_contains "$name: $asset неизменяем" \
    "$(curl --silent --head --max-time 5 "$base$asset" | tr '[:upper:]' '[:lower:]')" "immutable"

  expect_eq "$name: отсутствующий файл в assets — 404" "$(http_code "$base/assets/missing.js")" 404
  expect_eq "$name: отсутствующий хешированный файл — 404" "$(http_code "$base/missing-ABCD1234.js")" 404
  expect_eq "$name: POST отклонён" "$(http_code --request POST "$base/")" 405
  expect_not_contains "$name: обход пути не отдаёт файлы" \
    "$(curl --silent --path-as-is --max-time 5 "$base/../../etc/passwd" || true)" "root:"
}

plant_canary
check_build_context_excludes_env
build_images
for image in "$API_IMAGE" "$MIGRATE_IMAGE" "$WORKSPACE_IMAGE" "$ADMIN_IMAGE"; do
  check_not_root "$image"
  check_no_canary "$image"
done
check_api_runtime_surface
start_dependencies
run_migrations
check_api
check_client workspace "$WORKSPACE_IMAGE" '<div id="root">'
check_client admin "$ADMIN_IMAGE" '<app-root'
printf 'images-smoke: все проверки пройдены\n'
