#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

readonly TRIVY=${TRIVY:-trivy}
readonly MIGRATE_IGNORE_FILE="$REPO_ROOT/deploy/tests/.trivyignore.api-migrate"
readonly ANNOTATION_MAX_CHARS=16000

command -v "$TRIVY" >/dev/null || fail "не найден $TRIVY"

failed_images=()

escape_annotation_message() {
  local text=${1:0:ANNOTATION_MAX_CHARS}
  text=${text//'%'/'%25'}
  text=${text//$'\r'/'%0D'}
  text=${text//$'\n'/'%0A'}
  printf '%s' "$text"
}

report_failure() {
  local image=$1 status=$2 output=$3
  printf 'FAIL %s: trivy завершился с кодом %s\n' "$image" "$status" >&2
  if [ "${GITHUB_ACTIONS:-}" = true ]; then
    printf '::error title=trivy %s::%s\n' "${image%%:*}" "$(escape_annotation_message "$output")"
  fi
  failed_images+=("$image")
}

scan_image() {
  local image=$1 output status=0
  local ignore_args=()
  if [[ "$image" == "$MIGRATE_IMAGE" ]]; then
    ignore_args=(--ignorefile "$MIGRATE_IGNORE_FILE")
  fi
  docker image inspect "$image" >/dev/null 2>&1 || fail "нет образа $image: сначала deploy/tests/images-smoke.sh"
  output=$("$TRIVY" image --quiet --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 \
    "${ignore_args[@]}" "$image" 2>&1) || status=$?
  printf '%s\n' "$output"
  if [ "$status" -eq 0 ]; then
    pass "$image: нет исправимых HIGH/CRITICAL"
  else
    report_failure "$image" "$status" "$output"
  fi
}

for image in "$API_IMAGE" "$MIGRATE_IMAGE" "$WORKSPACE_IMAGE" "$ADMIN_IMAGE"; do
  scan_image "$image"
done

[ "${#failed_images[@]}" -eq 0 ] || fail "образы с исправимыми HIGH/CRITICAL или ошибкой trivy: ${failed_images[*]}"
printf 'images-scan: все образы чисты\n'
