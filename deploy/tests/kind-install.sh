#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

readonly IMAGE_TAG=${IMAGE_TAG:-ci}
readonly KIND_CLUSTER=${KIND_CLUSTER:-kind}
readonly HELM=${HELM:-helm}
readonly KUBECTL=${KUBECTL:-kubectl}
readonly CHART_DIR="$REPO_ROOT/deploy/helm/omniboard"
readonly FIXTURES="$REPO_ROOT/deploy/tests/kind/fixtures.yaml"
readonly PROBE_IMAGE="curlimages/curl@sha256:d94d07ba9e7d6de898b6d96c1a072f6f8266c687af78a74f380087a0addf5d17"
readonly CLIENT_API_ORIGIN="http://api.omniboard.localhost"
readonly INSTALL_TIMEOUT=10m
readonly FAILING_UPGRADE_TIMEOUT=3m
NAMESPACE="omniboard-ci-$(python3 -I -c 'import secrets; print(secrets.token_hex(4))')"
readonly NAMESPACE
readonly RELEASE=omniboard

kubectl_ns() { "$KUBECTL" --namespace "$NAMESPACE" "$@"; }
helm_ns() { "$HELM" --namespace "$NAMESPACE" "$@"; }

random_secret() { python3 -I -c 'import secrets; print(secrets.token_hex(16))'; }

diagnostics() {
  echo '--- диагностика ---' >&2
  kubectl_ns get all,networkpolicy,job,events -o wide >&2 || true
  kubectl_ns describe pods >&2 || true
  for pod in $(kubectl_ns get pods -o name 2>/dev/null); do
    echo "--- логи $pod ---" >&2
    kubectl_ns logs "$pod" --all-containers --tail=60 >&2 || true
  done
  helm_ns status "$RELEASE" >&2 || true
}

cleanup() {
  local status=$?
  [ "$status" -eq 0 ] || diagnostics
  if [ "${KEEP_NAMESPACE:-0}" != 1 ]; then
    "$HELM" --namespace "$NAMESPACE" uninstall "$RELEASE" --ignore-not-found >/dev/null 2>&1 || true
    "$KUBECTL" delete namespace "$NAMESPACE" --wait=false >/dev/null 2>&1 || true
  fi
  exit "$status"
}

require_kind_context() {
  local context
  for tool in "$HELM" "$KUBECTL" docker; do command -v "$tool" >/dev/null || fail "не найден $tool"; done
  context=$("$KUBECTL" config current-context)
  case "$context" in
    kind-*) pass "контекст $context" ;;
    *) fail "контекст $context не kind-*: скрипт создаёт и удаляет namespace и не должен работать на чужом кластере" ;;
  esac
}

build_and_load_images() {
  local images=(api api-migrate workspace admin)
  if [ "${SKIP_BUILD:-0}" != 1 ]; then
    docker build --quiet -f services/api/Dockerfile --target api -t "omniboard/api:$IMAGE_TAG" . >/dev/null
    docker build --quiet -f services/api/Dockerfile --target migrate -t "omniboard/api-migrate:$IMAGE_TAG" . >/dev/null
    docker build --quiet -f apps/workspace/Dockerfile --build-arg "VITE_API_ORIGIN=$CLIENT_API_ORIGIN" \
      -t "omniboard/workspace:$IMAGE_TAG" . >/dev/null
    docker build --quiet -f apps/admin/Dockerfile -t "omniboard/admin:$IMAGE_TAG" . >/dev/null
  fi
  for image in "${images[@]}"; do
    kind load docker-image --name "$KIND_CLUSTER" "omniboard/$image:$IMAGE_TAG" >/dev/null
  done
  pass "образы omniboard/*:$IMAGE_TAG загружены в kind"
}

prepare_namespace() {
  local db_password redis_password
  db_password=$(random_secret)
  redis_password=$(random_secret)
  "$KUBECTL" create namespace "$NAMESPACE" >/dev/null
  "$KUBECTL" label namespace "$NAMESPACE" \
    pod-security.kubernetes.io/enforce=restricted pod-security.kubernetes.io/enforce-version=latest \
    pod-security.kubernetes.io/audit=restricted pod-security.kubernetes.io/warn=restricted >/dev/null
  kubectl_ns create secret generic omniboard-ci-fixtures \
    --from-literal=POSTGRES_PASSWORD="$db_password" --from-literal=REDIS_PASSWORD="$redis_password" >/dev/null
  kubectl_ns apply -f "$FIXTURES" >/dev/null
  kubectl_ns rollout status deployment/omniboard-ci-postgres deployment/omniboard-ci-redis --timeout=180s >/dev/null \
    || fail 'фикстуры PostgreSQL и Redis не стали Ready'
  kubectl_ns create secret generic omniboard-api \
    --from-literal=DATABASE_URL="postgresql://omniboard:${db_password}@omniboard-ci-postgres:5432/omniboard" \
    --from-literal=REDIS_URL="redis://:${redis_password}@omniboard-ci-redis:6379" \
    --from-literal=JWT_ACCESS_SECRET="$(random_secret)$(random_secret)" >/dev/null
  pass "namespace $NAMESPACE (restricted), фикстуры и Secret готовы"
}

kustomize_dry_run() {
  local output stage
  for stage in deploy/k8s/overlays/prod/migrations deploy/k8s/overlays/prod; do
    output=$(kubectl_ns apply --dry-run=server -k "$stage" 2>&1) || fail "dry-run $stage: $output"
    case "$output" in
      *'would violate PodSecurity'*) fail "dry-run $stage: нарушение Pod Security: $output" ;;
    esac
    pass "kubectl apply --dry-run=server -k $stage"
  done
}

helm_install() {
  helm_ns install "$RELEASE" "$CHART_DIR" -f "$CHART_DIR/values-dev.yaml" -f "$CHART_DIR/ci/kind-values.yaml" \
    --set "images.api.tag=$IMAGE_TAG" --set "images.migrate.tag=$IMAGE_TAG" \
    --set "images.workspace.tag=$IMAGE_TAG" --set "images.admin.tag=$IMAGE_TAG" \
    "$@"
}

assert_migrations_applied() {
  local expected applied
  expected=$(find services/api/prisma/migrations -mindepth 1 -maxdepth 1 -type d | wc -l)
  applied=$(kubectl_ns exec deploy/omniboard-ci-postgres -- psql -U omniboard -d omniboard -At \
    -c 'select count(*) from _prisma_migrations where finished_at is not null and rolled_back_at is null')
  [ "$expected" -ge 1 ] || fail 'в services/api/prisma/migrations нет миграций'
  expect_eq 'применённых миграций в _prisma_migrations' "$applied" "$expected"
}

assert_workloads_ready() {
  kubectl_ns rollout status deployment/omniboard-api deployment/omniboard-workspace deployment/omniboard-admin \
    --timeout=120s >/dev/null || fail 'Deployment не стали Ready'
  pass 'API, workspace и admin Ready'
  [ -z "$(kubectl_ns get job omniboard-migrate --ignore-not-found -o name)" ] \
    || fail 'Job миграций не удалён после успеха (hook-delete-policy)'
  pass 'Job миграций выполнен и удалён hook-политикой'
}

assert_no_rate_limit_hits() {
  local restarts events
  restarts=$(kubectl_ns get pods -l app.kubernetes.io/name=api -o jsonpath='{range .items[*]}{.status.containerStatuses[*].restartCount}{"\n"}{end}' | awk '{ for (i = 1; i <= NF; i++) total += $i } END { print total + 0 }')
  expect_eq 'перезапуски подов API' "$restarts" 0
  events=$(kubectl_ns get events --field-selector reason=Unhealthy -o jsonpath='{.items[*].message}')
  expect_not_contains 'события Unhealthy без 429' "$events" '429'
}

run_helm_test() {
  local output
  output=$(helm_ns test "$RELEASE" --logs --timeout 120s 2>&1) || fail "helm test: $output"
  expect_contains 'helm test: GET /health' "$output" 'GET /health -> 200'
}

probe_api() {
  local name=$1 labels=() overrides phase
  shift
  [ "$#" -eq 0 ] || labels=(--labels "$(IFS=,; echo "$*")")
  overrides='{"spec":{"automountServiceAccountToken":false,"securityContext":{"runAsNonRoot":true,"runAsUser":65534,"seccompProfile":{"type":"RuntimeDefault"}},"containers":[{"name":"probe","image":"'"$PROBE_IMAGE"'","args":["--fail","--silent","--max-time","5","--output","/dev/null","http://omniboard-api:3000/health"],"securityContext":{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}}]}}'
  kubectl_ns run "$name" "${labels[@]}" --restart=Never --image="$PROBE_IMAGE" --overrides="$overrides" >/dev/null
  for phase in Succeeded Failed; do
    kubectl_ns wait --for=jsonpath='{.status.phase}'="$phase" "pod/$name" --timeout=60s >/dev/null 2>&1 && break
  done
  kubectl_ns get pod "$name" -o jsonpath='{.status.containerStatuses[0].state.terminated.exitCode}'
  kubectl_ns delete pod "$name" --ignore-not-found --wait=false >/dev/null
}

assert_network_policy_blocks_strangers() {
  local allowed blocked
  allowed=$(probe_api np-labeled omniboard.devstand24.ru/health-probe=true)
  expect_eq 'под с меткой пробы получает ответ API' "$allowed" 0
  blocked=$(probe_api np-plain)
  if [ "$blocked" != 0 ]; then
    expect_eq 'NetworkPolicy: под без метки пробы закрыт (таймаут curl)' "$blocked" 28
  elif [ "${REQUIRE_NETWORK_POLICY:-0}" = 1 ]; then
    fail 'CNI кластера не применяет NetworkPolicy, а REQUIRE_NETWORK_POLICY=1'
  else
    printf 'WARN CNI кластера не применяет NetworkPolicy: C8 проверена только по рендеру\n' >&2
  fi
}

assert_pod_security_enforced() {
  local output
  if output=$(kubectl_ns run psa-probe --restart=Never --image="$PROBE_IMAGE" \
    --overrides='{"spec":{"containers":[{"name":"x","image":"'"$PROBE_IMAGE"'","securityContext":{"privileged":true}}]}}' 2>&1); then
    kubectl_ns delete pod psa-probe --ignore-not-found --wait=false >/dev/null
    fail 'привилегированный под принят: Pod Security restricted не действует'
  fi
  expect_contains 'Pod Security restricted отклоняет привилегированный под' "$output" 'violates PodSecurity "restricted'
}

assert_failed_migration_blocks_upgrade() {
  local before after
  before=$(kubectl_ns get deployment omniboard-api -o jsonpath='{.metadata.generation}')
  if helm_ns upgrade "$RELEASE" "$CHART_DIR" --reuse-values --set images.migrate.tag=does-not-exist \
    --set migrate.activeDeadlineSeconds=30 --wait --wait-for-jobs --timeout "$FAILING_UPGRADE_TIMEOUT" >/dev/null 2>&1; then
    fail 'upgrade с недоступным образом миграций завершился успешно'
  fi
  pass 'upgrade с недоступным образом миграций завершился ошибкой'
  after=$(kubectl_ns get deployment omniboard-api -o jsonpath='{.metadata.generation}')
  expect_eq 'Deployment API не менялся упавшим upgrade' "$after" "$before"
  kubectl_ns rollout status deployment/omniboard-api --timeout=60s >/dev/null || fail 'API перестал быть Ready'
  pass 'работающий API остался Ready'
}

trap cleanup EXIT
require_kind_context
build_and_load_images
prepare_namespace
assert_pod_security_enforced
kustomize_dry_run
helm_install --wait --wait-for-jobs --timeout "$INSTALL_TIMEOUT" >/dev/null
pass 'helm install --wait --wait-for-jobs'
assert_migrations_applied
assert_workloads_ready
run_helm_test
assert_no_rate_limit_hits
assert_network_policy_blocks_strangers
helm_ns upgrade "$RELEASE" "$CHART_DIR" --reuse-values --wait --wait-for-jobs --timeout "$INSTALL_TIMEOUT" >/dev/null \
  || fail 'повторный helm upgrade'
pass 'повторный helm upgrade'
assert_failed_migration_blocks_upgrade
