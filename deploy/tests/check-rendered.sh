#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

readonly KUSTOMIZE=${KUSTOMIZE:-kustomize}
readonly HELM=${HELM:-helm}
readonly KUBECONFORM=${KUBECONFORM:-kubeconform}
readonly KUBERNETES_VERSION=${KUBERNETES_VERSION:-1.34.0}
readonly TESTS_DIR="$REPO_ROOT/deploy/tests"
readonly K8S_DIR="$REPO_ROOT/deploy/k8s"
readonly CHART_DIR="$REPO_ROOT/deploy/helm/omniboard"

for tool in "$KUSTOMIZE" "$HELM" "$KUBECONFORM"; do
  command -v "$tool" >/dev/null || fail "не найден $tool"
done
python3 -I -c 'import yaml' 2>/dev/null || fail 'нет PyYAML для python3 (пакет python3-yaml)'

RENDER_DIR=$(mktemp -d)
readonly RENDER_DIR
trap 'rm -rf "$RENDER_DIR"' EXIT

render() {
  local name=$1 stage=$2 env=$3 dir=$4 file="$RENDER_DIR/$1.yaml"
  "$KUSTOMIZE" build "$dir" >"$file" || fail "kustomize build $dir"
  "$KUBECONFORM" -strict -summary -kubernetes-version "$KUBERNETES_VERSION" "$file" || fail "kubeconform $name"
  local digest_args=()
  [ "$env" = prod ] && digest_args=(--require-pinned)
  python3 -I "$TESTS_DIR/check-rendered.py" --stage "$stage" --env "$env" "${digest_args[@]}" "$file" \
    || fail "проверки рендера $name"
}

render_helm() {
  local name=$1 env=$2 file="$RENDER_DIR/helm-$1.yaml" values=() checker_args=()
  shift 2
  while [ "$#" -gt 0 ] && [ "$1" != -- ]; do values+=(-f "$CHART_DIR/$1"); shift; done
  [ "$#" -eq 0 ] || { shift; checker_args=("$@"); }
  "$HELM" lint --strict "$CHART_DIR" "${values[@]}" >/dev/null || fail "helm lint --strict ($name)"
  "$HELM" template omniboard "$CHART_DIR" "${values[@]}" >"$file" || fail "helm template ($name)"
  "$KUBECONFORM" -strict -summary -kubernetes-version "$KUBERNETES_VERSION" "$file" || fail "kubeconform helm $name"
  [ "$env" = none ] && return 0
  python3 -I "$TESTS_DIR/check-rendered.py" --helm --env "$env" "${checker_args[@]}" "$file" \
    || fail "проверки рендера helm $name"
}

if ! compgen -G "$CHART_DIR/charts/*.tgz" >/dev/null; then
  "$HELM" dependency build "$CHART_DIR" >/dev/null || fail 'helm dependency build'
fi

render dev app dev "$K8S_DIR/overlays/dev"
render prod app prod "$K8S_DIR/overlays/prod"
render dev-migrations migrations dev "$K8S_DIR/overlays/dev/migrations"
render prod-migrations migrations prod "$K8S_DIR/overlays/prod/migrations"

readonly PLACEHOLDER_DIGEST=REPLACE_AT_RELEASE
readonly RELEASE_DIGEST=5f0d1c8e3b7a49d2a6c4e81f90b3d7a25c6e8f1049ab3d7c2e5f6081a9b4c3d2

release_gate() {
  local name=$1 stage=$2 rendered="$RENDER_DIR/$1.yaml" released="$RENDER_DIR/$1-released.yaml" output
  grep -q "@sha256:$PLACEHOLDER_DIGEST" "$rendered" || fail "$name: в prod-рендере нет заглушки $PLACEHOLDER_DIGEST"
  if output=$(python3 -I "$TESTS_DIR/check-rendered.py" --stage "$stage" --env prod --require-digest "$rendered" 2>&1); then
    fail "$name: --require-digest пропустил заглушку вместо digest"
  fi
  expect_contains "$name: выпуск отклоняет заглушку" "$output" 'kustomize edit set image'
  sed "s/@sha256:$PLACEHOLDER_DIGEST/@sha256:$RELEASE_DIGEST/" "$rendered" >"$released"
  python3 -I "$TESTS_DIR/check-rendered.py" --stage "$stage" --env prod --require-digest "$released" >/dev/null \
    || fail "$name: --require-digest отклонил настоящий digest"
  pass "$name: выпуск принимает настоящий digest"
}

release_gate prod app
release_gate prod-migrations migrations

render_helm default prod values.yaml
render_helm dev dev values-dev.yaml
render_helm prod prod ci/prod-values.yaml -- --secret-name omniboard-db --secret-name omniboard-redis --require-pinned
render_helm kind dev values-dev.yaml ci/kind-values.yaml
render_helm bitnami dev ci/bitnami-values.yaml -- --allow-secret
render_helm generic-ingress none ci/generic-ingress-values.yaml
if grep -q 'nginx.org/' "$RENDER_DIR/helm-generic-ingress.yaml"; then
  fail 'в рендере с ingress.mergeable=false остались аннотации nginx.org/'
fi
pass 'helm: значения другого Ingress-контроллера не содержат аннотаций F5'

python3 -I "$TESTS_DIR/check-rendered.py" --secret-example "$K8S_DIR/base/secret.example.yaml" \
  || fail 'secret.example.yaml содержит значения'
pass 'secret.example.yaml без значений'

python3 -I "$TESTS_DIR/check-rendered-negative.py" "$RENDER_DIR/prod.yaml" "$RENDER_DIR/prod-migrations.yaml" "$RENDER_DIR/helm-default.yaml" "$RENDER_DIR/helm-bitnami.yaml" \
  || fail 'проверки пропустили испорченный рендер'
pass 'испорченный рендер отклоняется'
