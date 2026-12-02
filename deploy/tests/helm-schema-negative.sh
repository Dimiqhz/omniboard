#!/usr/bin/env bash
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
cd "$REPO_ROOT"

readonly HELM=${HELM:-helm}
readonly CHART_DIR="$REPO_ROOT/deploy/helm/omniboard"
command -v "$HELM" >/dev/null || fail "не найден $HELM"
if ! compgen -G "$CHART_DIR/charts/*.tgz" >/dev/null; then
  "$HELM" dependency build "$CHART_DIR" >/dev/null || fail 'helm dependency build'
fi

reject() {
  local name=$1 expected=$2 output
  shift 2
  if output=$("$HELM" template omniboard "$CHART_DIR" "$@" 2>&1); then
    fail "$name: helm принял значения, которые должны отклоняться"
  fi
  case "$output" in
    *"$expected"*) pass "$name: отклонено («$expected»)" ;;
    *) fail "$name: отклонено, но не по ожидаемой причине («$expected»): $(printf '%s' "$output" | tail -n 3)" ;;
  esac
}

"$HELM" template omniboard "$CHART_DIR" >/dev/null || fail 'значения по умолчанию должны проходить'
for values in "$CHART_DIR"/ci/*.yaml; do
  "$HELM" template omniboard "$CHART_DIR" -f "$values" >/dev/null || fail "$values должен проходить"
done
pass 'значения по умолчанию и ci/*.yaml проходят'

reject 'строка в replicaCount' "/api/replicaCount" --set-string api.replicaCount=2
reject 'replicaCount 0' "/workspace/replicaCount" --set workspace.replicaCount=0
reject 'пустой тег образа' "/images/api/tag" --set images.api.tag=
reject 'тег latest' "/images/migrate/tag" --set images.migrate.tag=latest
reject 'digest не sha256' "/images/api/digest" --set images.api.digest=sha1:abc
reject 'образ helm test без digest' "/images/test/digest" --set images.test.digest=
reject 'неизвестный ключ верхнего уровня' "additional properties 'bogus' not allowed" --set bogus=1
reject 'неизвестный ключ образа' "additional properties 'foo' not allowed" --set images.api.foo=1
reject 'порт API вне диапазона' "/api/port" --set api.port=70000
reject 'ресурсы без limits' "/api/resources" --set api.resources.limits=null
reject 'слишком широкий CIDR БД' "/networkPolicy/database/cidrs/0" --set 'networkPolicy.database.cidrs={0.0.0.0/0}'
reject 'октет CIDR больше 255' "/networkPolicy/database/cidrs/0" --set 'networkPolicy.database.cidrs={999.1.1.1/24}'
reject 'secrets.create=false без имени Secret' "/secrets/existingSecret" --set secrets.existingSecret=
reject 'secrets.create=true без значений' "/secrets/data/jwtAccessSecret" --set secrets.create=true
reject 'заглушка вместо JWT-ключа' "/secrets/data/jwtAccessSecret" --set secrets.create=true \
  --set secrets.data.jwtAccessSecret=change-me-to-a-random-string-of-at-least-32-characters
reject 'подчарт PostgreSQL без secrets.create' "/secrets/create" --set postgresql.enabled=true
reject 'подчарт Redis без secrets.create' "/secrets/create" --set redis.enabled=true
reject 'подчарт PostgreSQL без пароля' "postgresql.auth.username обязателен" \
  --set postgresql.enabled=true --set secrets.create=true --set secrets.data.jwtAccessSecret=ci-only-jwt-access-secret-0123456789abcdef \
  --set secrets.data.redisUrl=redis://r:6379
reject 'minAvailable отрицательный' "/pdb/minAvailable" --set pdb.minAvailable=-1
reject 'хост не DNS-имя' "/ingress/hosts/api" --set ingress.hosts.api='Api_Host'
reject 'ingress.tls.enabled не булево' "/ingress/tls/enabled" --set-string ingress.tls.enabled=yes
