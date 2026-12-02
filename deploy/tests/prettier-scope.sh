#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

readonly PRETTIER=${PRETTIER:-node_modules/.bin/prettier}
readonly HELM_TEMPLATES=deploy/helm/omniboard/templates
[ -x "$PRETTIER" ] || fail "не найден $PRETTIER (выполните npm ci)"
command -v jq >/dev/null || fail 'не найден jq'

is_ignored() {
  "$PRETTIER" --file-info "$1" 2>/dev/null | jq -r '.ignored'
}

check_helm_templates_ignored() {
  local file count=0
  while IFS= read -r file; do
    expect_eq "prettier игнорирует $file" "$(is_ignored "$file")" true
    count=$((count + 1))
  done < <(git ls-files "$HELM_TEMPLATES" | grep -E '\.(yaml|yml|tpl)$')
  [ "$count" -gt 0 ] || fail "в $HELM_TEMPLATES нет шаблонов для проверки"
}

check_chart_config_not_ignored() {
  local file
  for file in deploy/helm/omniboard/values.yaml deploy/helm/omniboard/values.schema.json deploy/helm/omniboard/ci/prod-values.yaml; do
    expect_eq "prettier не игнорирует $file" "$(is_ignored "$file")" false
  done
}

check_new_yaml_and_json_formatted() {
  local files=()
  while IFS= read -r file; do
    files+=("$file")
  done < <(git ls-files deploy .github compose.yaml | grep -E '\.(yaml|yml|json)$' | grep -v "^$HELM_TEMPLATES/")
  [ "${#files[@]}" -gt 0 ] || fail 'нет YAML/JSON для проверки prettier'
  "$PRETTIER" --check "${files[@]}" >/dev/null 2>&1 || {
    "$PRETTIER" --check "${files[@]}" >&2 || true
    fail 'prettier --check: файлы YAML/JSON отформатированы не по правилам'
  }
  pass "prettier --check: ${#files[@]} файлов YAML/JSON"
}

check_helm_templates_ignored
check_chart_config_not_ignored
check_new_yaml_and_json_formatted
