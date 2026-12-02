#!/usr/bin/env bash
set -euo pipefail

[ "$#" -ge 3 ] && [ "$#" -le 4 ] || { echo 'использование: install-tool.sh <url> <sha256> <имя> [<путь в архиве>]' >&2; exit 2; }
readonly url=$1 expected_sha256=$2 name=$3 member=${4:-}
readonly tools=${TOOLS_DIR:-${RUNNER_TEMP:?нужен TOOLS_DIR или RUNNER_TEMP}/tools}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$tools"

curl --fail --silent --show-error --location --retry 3 --output "$work/download" "$url"
echo "$expected_sha256  $work/download" | sha256sum --check --status - \
  || { echo "FAIL sha256 $name не совпал с ожидаемым" >&2; exit 1; }

if [ -n "$member" ]; then
  tar --extract --gzip --file "$work/download" --directory "$work" "$member"
  install -m 0755 "$work/$member" "$tools/$name"
else
  install -m 0755 "$work/download" "$tools/$name"
fi
[ -z "${GITHUB_PATH:-}" ] || echo "$tools" >>"$GITHUB_PATH"
echo "ok   $name установлен в $tools"
