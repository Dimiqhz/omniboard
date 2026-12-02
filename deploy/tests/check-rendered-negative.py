#!/usr/bin/env python3
"""Проверка самих проверок: на испорченном рендере check-rendered.py обязан находить нарушение.

Запуск: check-rendered-negative.py <app-prod.yaml> <migrations-prod.yaml> <helm-prod.yaml>
Третий файл — `helm template` со значениями по умолчанию (prod); его проверяют в режиме --helm.
Каждая мутация портит один параметр безопасности; тест падает, если проверка её не заметила,
и тоже падает, если исходный рендер уже содержит нарушения (иначе мутации ничего не доказывают).
"""

import copy
import importlib.util
import pathlib
import sys

sys.dont_write_bytecode = True
CHECKER_PATH = pathlib.Path(__file__).resolve().with_name('check-rendered.py')

def load_checker():
    spec = importlib.util.spec_from_file_location('check_rendered', CHECKER_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

CHECKER = load_checker()

def find(objs, kind, name):
    return next(o for o in objs if o['kind'] == kind and o['metadata']['name'].startswith(name))

def container(objs, deployment):
    return find(objs, 'Deployment', deployment)['spec']['template']['spec']['containers'][0]

def pod_spec(objs, deployment):
    return find(objs, 'Deployment', deployment)['spec']['template']['spec']

def drop_read_only(objs):
    del container(objs, 'omniboard-api')['securityContext']['readOnlyRootFilesystem']

def drop_capabilities(objs):
    del container(objs, 'omniboard-workspace')['securityContext']['capabilities']

def drop_seccomp(objs):
    del pod_spec(objs, 'omniboard-admin')['securityContext']['seccompProfile']

def drop_run_as_non_root(objs):
    del pod_spec(objs, 'omniboard-api')['securityContext']['runAsNonRoot']

def mount_service_account_token(objs):
    pod_spec(objs, 'omniboard-api')['automountServiceAccountToken'] = True

def liveness_on_health(objs):
    api = container(objs, 'omniboard-api')
    api['livenessProbe'] = {'httpGet': {'path': '/health', 'port': 'http'}}

def drop_limits(objs):
    del container(objs, 'omniboard-admin')['resources']['limits']

def latest_image(objs):
    container(objs, 'omniboard-api')['image'] = 'omniboard/api:latest'

def untagged_image(objs):
    container(objs, 'omniboard-api')['image'] = 'omniboard/api'

def api_image_by_tag(objs):
    container(objs, 'omniboard-api')['image'] = 'omniboard/api:0.1.0'

def pin_app_images(objs, digest):
    for _obj, _labels, spec in CHECKER.pod_templates(objs):
        for item in [*spec.get('initContainers', []), *spec['containers']]:
            image = item['image']
            if CHECKER.APP_IMAGE_REPOSITORY_RE.search(image):
                item['image'] = image.split('@', 1)[0].split(':', 1)[0] + digest

def malformed_digest(objs):
    pin_app_images(objs, '@sha256:abc')

def zero_digest(objs):
    pin_app_images(objs, '@sha256:' + '0' * 64)

def placeholder_digest(objs):
    pin_app_images(objs, '@sha256:REPLACE_AT_RELEASE')

def add_secret(objs):
    objs.append({'apiVersion': 'v1', 'kind': 'Secret', 'metadata': {'name': 'omniboard-api'}, 'stringData': {'X': 'y'}})

def database_url_in_config_map(objs):
    find(objs, 'ConfigMap', 'omniboard-api-config')['data']['DATABASE_URL'] = 'postgresql://u:p@db:5432/x'

def database_url_literal_env(objs):
    env = container(objs, 'omniboard-api')['env']
    env[:] = [e for e in env if e['name'] != 'DATABASE_URL']
    env.append({'name': 'DATABASE_URL', 'value': 'postgresql://u:p@db:5432/x'})

def password_in_args(objs):
    container(objs, 'omniboard-api')['args'] = ['--redis-password=hunter2']

def timeout_on_http_ingress(objs):
    find(objs, 'Ingress', 'omniboard-api-http')['metadata']['annotations']['nginx.org/proxy-read-timeout'] = '3600s'

def short_websocket_timeout(objs):
    find(objs, 'Ingress', 'omniboard-api-socketio')['metadata']['annotations']['nginx.org/proxy-read-timeout'] = '60s'

def add_affinity(objs):
    find(objs, 'Ingress', 'omniboard-clients')['metadata']['annotations']['nginx.org/sticky-cookie-services'] = 'x'

def drop_body_limit(objs):
    del find(objs, 'Ingress', 'omniboard-clients')['metadata']['annotations']['nginx.org/client-max-body-size']

def drop_tls(objs):
    del find(objs, 'Ingress', 'omniboard-clients')['spec']['tls']

def drop_default_deny(objs):
    objs[:] = [o for o in objs if o['metadata']['name'] != 'omniboard-default-deny']

def datastore_rule(objs, app):
    """Политика и её правило egress к PostgreSQL: имя в Kustomize и Helm разное, порт 5432 общий."""
    for obj in objs:
        if obj['kind'] == 'NetworkPolicy' and obj['metadata']['name'].startswith(f'omniboard-{app}-egress'):
            for rule in obj['spec']['egress']:
                if any(port['port'] == 5432 for port in rule['ports']):
                    return obj, rule
    raise LookupError(f'нет правила egress к PostgreSQL у {app}')

def open_egress(objs):
    policy, _rule = datastore_rule(objs, 'api')
    policy['spec']['egress'].append({'to': [{'ipBlock': {'cidr': '0.0.0.0/0'}}], 'ports': [{'protocol': 'TCP', 'port': 443}]})

def wide_datastore_cidr(objs):
    _policy, rule = datastore_rule(objs, 'api')
    rule['to'][0]['ipBlock']['cidr'] = '10.0.0.0/8'

def egress_without_destination(objs):
    policy, _rule = datastore_rule(objs, 'api')
    policy['spec']['egress'].append({'ports': [{'protocol': 'TCP', 'port': 5432}]})

def single_api_replica(objs):
    find(objs, 'HorizontalPodAutoscaler', 'omniboard-api')['spec']['minReplicas'] = 1

def pinned_api_replicas(objs):
    find(objs, 'Deployment', 'omniboard-api')['spec']['replicas'] = 2

def wrong_config_map_reference(objs):
    container(objs, 'omniboard-api')['envFrom'][0]['configMapRef']['name'] = 'omniboard-missing-config'

APP_MUTATIONS = [
    (drop_read_only, 'readOnlyRootFilesystem'),
    (drop_capabilities, 'capabilities.drop'),
    (drop_seccomp, 'seccompProfile'),
    (drop_run_as_non_root, 'runAsNonRoot'),
    (mount_service_account_token, 'automountServiceAccountToken'),
    (liveness_on_health, 'livenessProbe'),
    (drop_limits, 'resources'),
    (latest_image, 'latest'),
    (untagged_image, 'без тега'),
    (add_secret, 'Secret'),
    (database_url_in_config_map, 'ConfigMap'),
    (database_url_literal_env, 'DATABASE_URL не из secretKeyRef'),
    (password_in_args, 'секрет в command/args'),
    (timeout_on_http_ingress, 'таймауты заданы не только'),
    (short_websocket_timeout, 'proxy-read-timeout'),
    (add_affinity, 'affinity'),
    (drop_body_limit, 'размер тела'),
    (drop_tls, 'нет TLS'),
    (drop_default_deny, 'default-deny'),
    (open_egress, '0.0.0.0/0'),
    (wide_datastore_cidr, 'слишком широкий ipBlock'),
    (egress_without_destination, 'без to'),
    (single_api_replica, 'minReplicas'),
    (pinned_api_replicas, 'replicas'),
    (wrong_config_map_reference, 'отсутствующий ConfigMap'),
]

def job(objs):
    return find(objs, 'Job', 'omniboard-migrate')

def job_drop_security_context(objs):
    del job(objs)['spec']['template']['spec']['containers'][0]['securityContext']

def job_drop_deadline(objs):
    del job(objs)['spec']['activeDeadlineSeconds']

def job_unlimited_retries(objs):
    job(objs)['spec']['backoffLimit'] = 6

def migrate_image_by_tag(objs):
    job(objs)['spec']['template']['spec']['containers'][0]['image'] = 'omniboard/api-migrate:0.1.0'

def job_extra_secret(objs):
    job(objs)['spec']['template']['spec']['containers'][0]['env'].append(
        {'name': 'JWT_ACCESS_SECRET', 'valueFrom': {'secretKeyRef': {'name': 'omniboard-api', 'key': 'JWT_ACCESS_SECRET'}}}
    )

def job_redis_egress(objs):
    _policy, rule = datastore_rule(objs, 'migrate')
    rule['ports'].append({'protocol': 'TCP', 'port': 6379})

MIGRATION_MUTATIONS = [
    (job_drop_security_context, 'allowPrivilegeEscalation'),
    (job_drop_deadline, 'activeDeadlineSeconds'),
    (job_unlimited_retries, 'backoffLimit'),
    (job_extra_secret, 'лишние переменные'),
    (job_redis_egress, 'egress-порты'),
]

def hook_annotations(objs, kind, name):
    return find(objs, kind, name)['metadata']['annotations']

def test_pod(objs):
    return find(objs, 'Pod', 'omniboard-test-health')

def job_without_hook(objs):
    del hook_annotations(objs, 'Job', 'omniboard-migrate')['helm.sh/hook']

def job_keeps_failed_hook_state(objs):
    hook_annotations(objs, 'Job', 'omniboard-migrate')['helm.sh/hook-delete-policy'] = 'hook-succeeded'

def migrate_account_not_hook(objs):
    del find(objs, 'ServiceAccount', 'omniboard-migrate')['metadata']['annotations']

def migrate_account_same_weight(objs):
    hook_annotations(objs, 'ServiceAccount', 'omniboard-migrate')['helm.sh/hook-weight'] = '0'

def migrate_account_no_recreate(objs):
    hook_annotations(objs, 'ServiceAccount', 'omniboard-migrate')['helm.sh/hook-delete-policy'] = 'hook-succeeded'

def job_reads_config_map(objs):
    job(objs)['spec']['template']['spec']['containers'][0]['envFrom'] = [{'configMapRef': {'name': 'omniboard-api-config'}}]

def test_without_fail(objs):
    args = test_pod(objs)['spec']['containers'][0]['args']
    args.remove('--fail')

def test_without_probe_label(objs):
    del test_pod(objs)['metadata']['labels']['omniboard.devstand24.ru/health-probe']

def test_image_by_tag(objs):
    test_pod(objs)['spec']['containers'][0]['image'] = 'curlimages/curl:8.18.0'

def test_as_root(objs):
    del test_pod(objs)['spec']['securityContext']['runAsNonRoot']

def test_open_egress(objs):
    find(objs, 'NetworkPolicy', 'omniboard-test-egress')['spec']['egress'].append(
        {'to': [{'ipBlock': {'cidr': '10.0.0.0/8'}}], 'ports': [{'protocol': 'TCP', 'port': 443}]}
    )

def add_foreign_object(objs):
    objs.append({'apiVersion': 'v1', 'kind': 'ConfigMap', 'metadata': {'name': 'stray', 'labels': {}}, 'data': {}})

HELM_MUTATIONS = [
    (job_without_hook, 'hook Job'),
    (job_keeps_failed_hook_state, 'hook-delete-policy'),
    (migrate_account_not_hook, 'нужен hook'),
    (migrate_account_same_weight, 'weight меньше'),
    (migrate_account_no_recreate, 'before-hook-creation'),
    (job_reads_config_map, 'использует ConfigMap'),
    (test_without_fail, 'без --fail'),
    (test_without_probe_label, 'метки omniboard.devstand24.ru/health-probe'),
    (test_image_by_tag, 'digest'),
    (test_as_root, 'runAsNonRoot'),
    (test_open_egress, 'egress-порты'),
    (add_foreign_object, 'не подчарт Bitnami'),
]

def secret_outside_hook(objs):
    objs.append({
        'apiVersion': 'v1', 'kind': 'Secret', 'metadata': {'name': 'omniboard-api', 'labels': {'app.kubernetes.io/part-of': 'omniboard'}},
        'stringData': {'DATABASE_URL': 'x'},
    })

def secret_becomes_hook(objs):
    """При подчарте Secret обязан быть обычным ресурсом: Deployment API читает его при helm install --wait."""
    find(objs, 'Secret', 'omniboard-api')['metadata']['annotations'] = {'helm.sh/hook': 'post-install,pre-upgrade'}

def migrate_account_becomes_hook(objs):
    find(objs, 'ServiceAccount', 'omniboard-migrate')['metadata']['annotations'] = {'helm.sh/hook': 'post-install,pre-upgrade'}

SUBCHART_MUTATIONS = [
    (secret_becomes_hook, 'Secret — hook'),
    (migrate_account_becomes_hook, 'нужен обычный ресурс'),
]

def low_health_limit(objs):
    find(objs, 'ConfigMap', 'omniboard-api-config')['data']['HEALTH_LIMIT_PER_MINUTE'] = '60'

def run_mutations(checker, objs, stage, mutations, env='prod', **options):
    failures = []
    for mutate, expected in mutations:
        broken = copy.deepcopy(objs)
        mutate(broken)
        errors = checker.check(broken, stage, env, **options)
        if not any(expected in error for error in errors):
            failures.append(f'{mutate.__name__}: проверка не нашла «{expected}», получено {errors}')
        else:
            print(f'ok   {mutate.__name__}: найдено «{expected}»')
    return failures

def release_digest_accepted(checker, objs, stage):
    released = copy.deepcopy(objs)
    pin_app_images(released, '@sha256:' + '5f0d1c8e' * 8)
    errors = checker.check(released, stage, 'prod', require_digest=True)
    print(f'ok   release_digest_accepted {stage}' if not errors else f'FAIL {errors}')
    return [f'release_digest_accepted {stage}: настоящий digest отклонён: {errors}'] if errors else []

def pinned_placeholder_accepted(checker, objs, stage):
    placeholder = copy.deepcopy(objs)
    pin_app_images(placeholder, '@sha256:REPLACE_AT_RELEASE')
    errors = checker.check(placeholder, stage, 'prod', require_pinned=True)
    print(f'ok   pinned_placeholder_accepted {stage}' if not errors else f'FAIL {errors}')
    return [f'pinned_placeholder_accepted {stage}: заглушка отклонена в обычном рендере: {errors}'] if errors else []

def main(argv):
    checker = CHECKER
    app = checker.load_objects(argv[0])
    migrations = checker.load_objects(argv[1])
    helm = checker.load_objects(argv[2])
    helm_subcharts = checker.load_objects(argv[3])
    baseline = (
        checker.check(app, 'app', 'prod', require_pinned=True)
        + checker.check(migrations, 'migrations', 'prod', require_pinned=True)
        + checker.check(helm, 'app', 'prod', helm=True)
        + checker.check(helm_subcharts, 'app', 'dev', helm=True, allow_secret=True)
    )
    if baseline:
        print(f'FAIL исходный рендер уже нарушает проверки: {baseline}', file=sys.stderr)
        return 1
    failures = run_mutations(checker, app, 'app', APP_MUTATIONS)
    failures += run_mutations(checker, migrations, 'migrations', MIGRATION_MUTATIONS)
    failures += run_mutations(checker, app, 'app', [(api_image_by_tag, 'не закреплён по digest')], require_pinned=True)
    failures += run_mutations(checker, migrations, 'migrations', [(migrate_image_by_tag, 'не закреплён по digest')], require_pinned=True)
    failures += run_mutations(checker, app, 'app', [(api_image_by_tag, 'не закреплён по digest')], require_digest=True)
    failures += run_mutations(checker, migrations, 'migrations', [(migrate_image_by_tag, 'не закреплён по digest')], require_digest=True)
    failures += run_mutations(checker, app, 'app', [(malformed_digest, 'не sha256 из 64')], require_pinned=True)
    failures += run_mutations(checker, app, 'app', [(placeholder_digest, 'с заглушкой')], require_digest=True)
    failures += run_mutations(checker, app, 'app', [(zero_digest, 'с заглушкой')], require_digest=True)
    failures += run_mutations(checker, migrations, 'migrations', [(placeholder_digest, 'с заглушкой')], require_digest=True)
    failures += release_digest_accepted(checker, app, 'app') + release_digest_accepted(checker, migrations, 'migrations')
    failures += pinned_placeholder_accepted(checker, app, 'app') + pinned_placeholder_accepted(checker, migrations, 'migrations')
    failures += run_mutations(checker, helm, 'app', APP_MUTATIONS, helm=True)
    failures += run_mutations(checker, helm, 'app', MIGRATION_MUTATIONS, helm=True)
    failures += run_mutations(checker, helm, 'app', HELM_MUTATIONS, helm=True)
    failures += run_mutations(checker, helm, 'app', [(secret_outside_hook, 'Secret вне hook')], helm=True, allow_secret=True)
    failures += run_mutations(checker, helm, 'app', [(low_health_limit, 'HEALTH_LIMIT_PER_MINUTE')], helm=True)
    failures += run_mutations(checker, helm_subcharts, 'app', SUBCHART_MUTATIONS, 'dev', helm=True, allow_secret=True)
    for failure in failures:
        print(f'FAIL {failure}', file=sys.stderr)
    return 1 if failures else 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
