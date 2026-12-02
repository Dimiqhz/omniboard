#!/usr/bin/env python3
"""Проверки отрендеренных манифестов Kustomize и Helm (то, чего не видит kubeconform).

Запуск: check-rendered.py --stage app|migrations --env dev|prod <rendered.yaml>
        check-rendered.py --helm --env dev|prod [--allow-secret] [--secret-name имя …] <rendered.yaml>
Флаг --require-pinned: образы приложения (omniboard/…) обязаны быть закреплены по @sha256; заглушка REPLACE_AT_RELEASE
в prod-оверлеях допустима (рендер в CI, реестра образов в репозитории нет).
Флаг --require-digest (выпуск): заглушка не проходит, нужен настоящий digest — 64 hex-символа, не нули.
Шаг выпуска после сборки и публикации образов: kustomize edit set image omniboard/api=omniboard/api@sha256:<digest>
(так же api-migrate в overlays/prod/migrations, workspace, admin) или helm --set images.api.digest=sha256:<digest>.
В режиме --helm рендер `helm template` проверяется целиком: приложение, Job миграций как hook, helm test.
Ненулевой код выхода и список нарушений в stderr, если хоть одна проверка не прошла.
Идентификаторы C6, C7, C8, C10, C11 и A6 — из плана задачи (security_checks, acceptance).
"""

import argparse
import ipaddress
import re
import sys

import yaml

ALLOWED_KINDS = {
    'ServiceAccount',
    'ConfigMap',
    'Service',
    'Deployment',
    'Job',
    'HorizontalPodAutoscaler',
    'PodDisruptionBudget',
    'NetworkPolicy',
    'Ingress',
    'Pod',
}
SECRET_NAME_RE = re.compile(r'DATABASE_URL|REDIS_URL|PASSWORD|SECRET|TOKEN', re.IGNORECASE)
URL_WITH_CREDENTIALS_RE = re.compile(r'[a-z][a-z0-9+.-]*://[^/\s:@]*:[^/\s@]+@', re.IGNORECASE)
AFFINITY_RE = re.compile(r'affinity|sticky|session-cookie', re.IGNORECASE)
SECRET_ENV_NAMES = {'DATABASE_URL', 'REDIS_URL', 'JWT_ACCESS_SECRET'}
API_SECRET_NAME = 'omniboard-api'
secret_names = {API_SECRET_NAME}
HOOK_ANNOTATION = 'helm.sh/hook'
HOOK_WEIGHT_ANNOTATION = 'helm.sh/hook-weight'
HOOK_DELETE_ANNOTATION = 'helm.sh/hook-delete-policy'
MIGRATE_DELETE_POLICY = {'before-hook-creation', 'hook-succeeded'}
PROBE_LABEL = 'omniboard.devstand24.ru/health-probe'
MIN_HEALTH_LIMIT_PER_MINUTE = 300
SUBCHART_NAMES = {'postgresql', 'redis'}
APP_LABEL = 'app.kubernetes.io/name'
PART_OF_LABEL = 'app.kubernetes.io/part-of'
MIN_CIDR_PREFIX = {'dev': 8, 'prod': 16}
WEBSOCKET_PATH = '/socket.io/'
WEBSOCKET_TIMEOUT = '3600s'
API_PORT = 3000
TEST_POD_NAME = 'omniboard-test-health'
NGINX_PORT = 8080
APP_IMAGE_REPOSITORY_RE = re.compile(r'(^|/)omniboard/[a-z-]+(:|@|$)')
DIGEST_RE = re.compile(r'@sha256:([^@]*)$')
REAL_DIGEST_RE = re.compile(r'[0-9a-f]{64}')
DIGEST_PLACEHOLDER = 'REPLACE_AT_RELEASE'
ZERO_DIGEST = '0' * 64
RELEASE_DIGEST_HINT = 'kustomize edit set image omniboard/<имя>=omniboard/<имя>@sha256:<digest> или helm --set images.<имя>.digest=sha256:<digest>'

HOSTS = {
    'dev': {
        'scheme': 'http',
        'workspace': 'omniboard.localhost',
        'admin': 'admin.omniboard.localhost',
        'api': 'api.omniboard.localhost',
    },
    'prod': {
        'scheme': 'https',
        'workspace': 'omniboard.devstand24.ru',
        'admin': 'admin.omniboard.devstand24.ru',
        'api': 'api.omniboard.devstand24.ru',
    },
}
DNS_PORTS = {('UDP', 53), ('TCP', 53)}
API_EGRESS_PORTS = DNS_PORTS | {('TCP', 5432), ('TCP', 6379)}
MIGRATE_EGRESS_PORTS = DNS_PORTS | {('TCP', 5432)}

def load_objects(path):
    with open(path, encoding='utf-8') as handle:
        return [doc for doc in yaml.safe_load_all(handle) if doc]

def name_of(obj):
    return f"{obj['kind']}/{obj['metadata']['name']}"

def pod_templates(objs):
    """(объект, метки пода, spec пода) для Deployment, Job и отдельных Pod (helm test)."""
    for obj in objs:
        if obj['kind'] in ('Deployment', 'Job'):
            template = obj['spec']['template']
            yield obj, template['metadata'].get('labels', {}), template['spec']
        elif obj['kind'] == 'Pod':
            yield obj, obj['metadata'].get('labels', {}), obj['spec']

def effective(container, pod_spec, key):
    """Значение поля securityContext: контейнер важнее пода."""
    value = (container.get('securityContext') or {}).get(key)
    return value if value is not None else (pod_spec.get('securityContext') or {}).get(key)

def hook_events(obj):
    return set(filter(None, obj['metadata'].get('annotations', {}).get(HOOK_ANNOTATION, '').split(',')))

def check_kinds(objs, errors, allow_secret, subcharts=False):
    for obj in objs:
        if obj['kind'] == 'Secret' and allow_secret:
            if subcharts and hook_events(obj):
                errors.append(f'[C11] {name_of(obj)}: при подчарте Secret — hook, а Deployment читает его как обычный ресурс: helm install --wait не завершится')
            elif not subcharts and not hook_events(obj):
                errors.append(f'[C11] {name_of(obj)}: Secret вне hook создаётся после Job миграций')
        elif obj['kind'] not in ALLOWED_KINDS:
            errors.append(f"[C7] недопустимый kind {name_of(obj)} (Secret с значениями в рендер не попадает)")

def check_config_maps(objs, errors):
    for obj in objs:
        if obj['kind'] != 'ConfigMap':
            continue
        for key, value in (obj.get('data') or {}).items():
            if SECRET_NAME_RE.search(key) or URL_WITH_CREDENTIALS_RE.search(str(value)):
                errors.append(f'[C7] {name_of(obj)}: ключ {key} похож на секрет')

def container_security_errors(pod_name, container, pod_spec):
    errors = []
    prefix = f"[C6] {pod_name}/{container['name']}"
    checks = {
        'allowPrivilegeEscalation': lambda v: v is False,
        'readOnlyRootFilesystem': lambda v: v is True,
        'runAsNonRoot': lambda v: v is True,
        'runAsUser': lambda v: isinstance(v, int) and v > 0,
    }
    for key, ok in checks.items():
        if not ok(effective(container, pod_spec, key)):
            errors.append(f'{prefix}: {key} не задан безопасно')
    capabilities = (container.get('securityContext') or {}).get('capabilities') or {}
    if capabilities.get('drop') != ['ALL'] or capabilities.get('add'):
        errors.append(f'{prefix}: capabilities.drop должен быть [ALL] без add')
    if (effective(container, pod_spec, 'seccompProfile') or {}).get('type') != 'RuntimeDefault':
        errors.append(f'{prefix}: seccompProfile не RuntimeDefault')
    if effective(container, pod_spec, 'privileged'):
        errors.append(f'{prefix}: privileged')
    return errors

def resources_errors(pod_name, container):
    resources = container.get('resources') or {}
    missing = [
        f'{section}.{kind}'
        for section in ('requests', 'limits')
        for kind in ('cpu', 'memory')
        if not (resources.get(section) or {}).get(kind)
    ]
    return [f"[A3] {pod_name}/{container['name']}: нет resources {', '.join(missing)}"] if missing else []

def image_errors(pod_name, container):
    image = container.get('image', '')
    last = image.rsplit('/', 1)[-1]
    has_pin = '@sha256:' in image or ':' in last
    if not has_pin or last.endswith(':latest'):
        return [f"[A3] {pod_name}/{container['name']}: образ {image} без тега/digest или с latest"]
    return []

def is_real_digest(value):
    return REAL_DIGEST_RE.fullmatch(value) is not None and value != ZERO_DIGEST

def is_digest_placeholder(value):
    return value in (DIGEST_PLACEHOLDER, ZERO_DIGEST)

def digest_errors(pod_name, container, release=False):
    """Образ приложения закреплён по digest: тег в реестре изменяем, подмену содержимого он не покажет.

    Обычный рендер (dev, CI) допускает заглушку REPLACE_AT_RELEASE, релизный (release=True) — только настоящий digest.
    """
    image = container.get('image', '')
    if not APP_IMAGE_REPOSITORY_RE.search(image):
        return []
    prefix = f"[S2] {pod_name}/{container['name']}"
    match = DIGEST_RE.search(image)
    if not match:
        return [f'{prefix}: образ приложения {image} не закреплён по digest']
    value = match.group(1)
    if is_real_digest(value):
        return []
    if not is_digest_placeholder(value):
        return [f'{prefix}: digest образа {image} не sha256 из 64 hex-символов и не заглушка {DIGEST_PLACEHOLDER}']
    if release:
        return [f'{prefix}: образ {image} с заглушкой вместо digest; подставьте digest после публикации: {RELEASE_DIGEST_HINT}']
    return []

def secret_leak_errors(pod_name, container):
    errors = []
    for text in [*(container.get('command') or []), *(container.get('args') or [])]:
        if SECRET_NAME_RE.search(str(text)) or URL_WITH_CREDENTIALS_RE.search(str(text)):
            errors.append(f"[C7] {pod_name}/{container['name']}: секрет в command/args")
    for env in container.get('env') or []:
        from_secret = (env.get('valueFrom') or {}).get('secretKeyRef')
        if env['name'] in SECRET_ENV_NAMES and not from_secret:
            errors.append(f"[C7] {pod_name}/{container['name']}: {env['name']} не из secretKeyRef")
        if from_secret and from_secret['name'] not in secret_names:
            errors.append(f"[C7] {pod_name}/{container['name']}: чужой Secret {from_secret['name']}")
        if 'value' in env and URL_WITH_CREDENTIALS_RE.search(str(env['value'])):
            errors.append(f"[C7] {pod_name}/{container['name']}: учётные данные в env {env['name']}")
    return errors

def volume_errors(pod_name, pod_spec):
    errors = []
    volumes = {volume['name']: volume for volume in pod_spec.get('volumes') or []}
    for volume in volumes.values():
        if set(volume) - {'name', 'emptyDir'}:
            errors.append(f"[C6] {pod_name}: том {volume['name']} не emptyDir")
    for container in pod_spec['containers']:
        for mount in container.get('volumeMounts') or []:
            if mount['name'] not in volumes:
                errors.append(f"[A3] {pod_name}: монтирование {mount['name']} без тома")
    return errors

def pod_spec_errors(pod_name, pod_spec):
    errors = volume_errors(pod_name, pod_spec)
    if pod_spec.get('automountServiceAccountToken') is not False:
        errors.append(f'[C6] {pod_name}: automountServiceAccountToken не false')
    for flag in ('hostNetwork', 'hostPID', 'hostIPC'):
        if pod_spec.get(flag):
            errors.append(f'[C6] {pod_name}: {flag}')
    containers = [*pod_spec.get('initContainers', []), *pod_spec['containers']]
    for container in containers:
        errors += container_security_errors(pod_name, container, pod_spec)
        errors += resources_errors(pod_name, container)
        errors += image_errors(pod_name, container)
        errors += secret_leak_errors(pod_name, container)
    return errors

def check_pods(objs, errors, require_pinned=False, require_digest=False):
    for obj, _labels, pod_spec in pod_templates(objs):
        errors += pod_spec_errors(name_of(obj), pod_spec)
        if require_pinned or require_digest:
            for container in [*pod_spec.get('initContainers', []), *pod_spec['containers']]:
                errors += digest_errors(name_of(obj), container, release=require_digest)

def check_references(objs, errors):
    """ConfigMap и ServiceAccount, на которые ссылаются поды, есть в рендере (в том числе после хеш-суффикса)."""
    config_maps = {o['metadata']['name']: o.get('data') or {} for o in objs if o['kind'] == 'ConfigMap'}
    accounts = {o['metadata']['name'] for o in objs if o['kind'] == 'ServiceAccount'}
    for obj, _labels, pod_spec in pod_templates(objs):
        if pod_spec.get('serviceAccountName') not in accounts:
            errors.append(f'[A3] {name_of(obj)}: ServiceAccount {pod_spec.get("serviceAccountName")} не в рендере')
        for container in pod_spec['containers']:
            for source in container.get('envFrom') or []:
                if source.get('configMapRef', {}).get('name') not in config_maps:
                    errors.append(f'[A3] {name_of(obj)}: envFrom ссылается на отсутствующий ConfigMap')
            for env in container.get('env') or []:
                ref = (env.get('valueFrom') or {}).get('configMapKeyRef')
                if ref and ref['key'] not in config_maps.get(ref['name'], {}):
                    errors.append(f'[A3] {name_of(obj)}: {env["name"]} ссылается на отсутствующий ключ ConfigMap')

def probe_kind(container, probe):
    handlers = [k for k in ('httpGet', 'tcpSocket', 'exec', 'grpc') if k in (container.get(probe) or {})]
    return handlers[0] if len(handlers) == 1 else None

def check_probes(objs, errors):
    for obj in objs:
        if obj['kind'] != 'Deployment':
            continue
        container = obj['spec']['template']['spec']['containers'][0]
        is_api = obj['metadata']['name'] == 'omniboard-api'
        expected = {
            'startupProbe': 'httpGet',
            'readinessProbe': 'httpGet',
            'livenessProbe': 'tcpSocket' if is_api else 'httpGet',
        }
        expected_path = '/health' if is_api else '/'
        for probe, kind in expected.items():
            if probe_kind(container, probe) != kind:
                errors.append(f'[A3] {name_of(obj)}: {probe} должен быть {kind}')
            elif kind == 'httpGet' and container[probe]['httpGet']['path'] != expected_path:
                errors.append(f'[A3] {name_of(obj)}: {probe} должен ходить на {expected_path}')

def check_job(objs, errors):
    jobs = [o for o in objs if o['kind'] == 'Job']
    if len(jobs) != 1 or jobs[0]['metadata']['name'] != 'omniboard-migrate':
        errors.append('[C11] ожидается ровно один Job omniboard-migrate')
        return
    spec = jobs[0]['spec']
    if not 0 <= spec.get('backoffLimit', -1) <= 2:
        errors.append('[C11] backoffLimit должен быть задан и ≤ 2')
    for key in ('activeDeadlineSeconds', 'ttlSecondsAfterFinished'):
        if not spec.get(key):
            errors.append(f'[C11] у Job не задан {key}')
    if spec['template']['spec'].get('restartPolicy') not in ('Never', 'OnFailure'):
        errors.append('[C11] у Job restartPolicy должен быть Never или OnFailure')
    env = {e['name']: e for e in spec['template']['spec']['containers'][0].get('env', [])}
    if set(env) - {'HOME', 'DATABASE_URL'}:
        errors.append('[C7] Job получает лишние переменные (нужен только DATABASE_URL)')

def check_deployments(objs, env, errors):
    deployments = {o['metadata']['name']: o for o in objs if o['kind'] == 'Deployment'}
    if set(deployments) != {'omniboard-api', 'omniboard-workspace', 'omniboard-admin'}:
        errors.append(f'[A3] набор Deployment: {sorted(deployments)}')
        return
    if 'replicas' in deployments['omniboard-api']['spec']:
        errors.append('[A3] у Deployment API задан replicas: число реплик ведёт HPA')
    minimum = 2 if env == 'prod' else 1
    for name in ('omniboard-workspace', 'omniboard-admin'):
        if deployments[name]['spec'].get('replicas', 0) < minimum:
            errors.append(f'[A3] {name}: replicas < {minimum}')
    for obj in deployments.values():
        template_labels = obj['spec']['template']['metadata']['labels']
        selector = obj['spec']['selector']['matchLabels']
        if not selector.items() <= template_labels.items():
            errors.append(f'[A3] {name_of(obj)}: selector не совпадает с метками пода')

def check_scaling(objs, env, errors):
    autoscalers = [o for o in objs if o['kind'] == 'HorizontalPodAutoscaler']
    budgets = [o for o in objs if o['kind'] == 'PodDisruptionBudget']
    if len(autoscalers) != 1 or autoscalers[0]['spec']['scaleTargetRef']['name'] != 'omniboard-api':
        errors.append('[A3] HPA должен быть один и только для omniboard-api')
        return
    if env == 'prod' and autoscalers[0]['spec']['minReplicas'] < 2:
        errors.append('[A3] prod: minReplicas у HPA API < 2')
    if len(budgets) != 1:
        errors.append('[A3] PDB должен быть один (для api)')
        return
    spec = budgets[0]['spec']
    if env == 'prod' and spec.get('minAvailable') != 1:
        errors.append('[A3] prod: PDB должен иметь minAvailable: 1')
    if (('minAvailable' in spec) == ('maxUnavailable' in spec)):
        errors.append('[A3] PDB: нужно ровно одно из minAvailable и maxUnavailable')

def check_services(objs, errors):
    deployments = {o['metadata']['name']: o for o in objs if o['kind'] == 'Deployment'}
    for service in (o for o in objs if o['kind'] == 'Service'):
        target = deployments.get(service['metadata']['name'])
        if target is None:
            errors.append(f'[A3] {name_of(service)}: нет одноимённого Deployment')
            continue
        labels = target['spec']['template']['metadata']['labels']
        if not service['spec']['selector'].items() <= labels.items():
            errors.append(f'[A3] {name_of(service)}: selector не совпадает с подами')
        port_names = {p.get('name') for p in target['spec']['template']['spec']['containers'][0]['ports']}
        if {p['targetPort'] for p in service['spec']['ports']} - port_names:
            errors.append(f'[A3] {name_of(service)}: targetPort не среди портов контейнера')

def selects(policy, labels):
    selector = policy['spec']['podSelector'].get('matchLabels') or {}
    return selector.items() <= labels.items()

def rule_ports(rules):
    return {(p.get('protocol', 'TCP'), p['port']) for rule in rules for p in rule.get('ports', [])}

def policy_rule_errors(policy, env):
    errors = []
    spec = policy['spec']
    for direction, peers in (('ingress', 'from'), ('egress', 'to')):
        for rule in spec.get(direction) or []:
            if not rule.get(peers) or not rule.get('ports'):
                errors.append(f'[C8] {name_of(policy)}: правило {direction} без {peers} или ports')
            for peer in rule.get(peers) or []:
                cidr = (peer.get('ipBlock') or {}).get('cidr')
                if cidr and ipaddress.ip_network(cidr).prefixlen < MIN_CIDR_PREFIX[env]:
                    errors.append(f'[C8] {name_of(policy)}: слишком широкий ipBlock {cidr}')
    return errors

def egress_ports_for(policies, labels):
    selected = [p for p in policies if selects(p, labels) and 'Egress' in p['spec'].get('policyTypes', [])]
    return rule_ports(rule for p in selected for rule in p['spec'].get('egress') or [])

def check_network_policies(objs, stage, env, errors):
    policies = [o for o in objs if o['kind'] == 'NetworkPolicy']
    for policy in policies:
        errors += policy_rule_errors(policy, env)
    if stage == 'app':
        denies = [
            p for p in policies
            if set(p['spec'].get('policyTypes', [])) == {'Ingress', 'Egress'}
            and not p['spec'].get('ingress') and not p['spec'].get('egress')
        ]
        for obj, labels, _spec in pod_templates(objs):
            if not any(selects(p, labels) for p in denies):
                errors.append(f'[C8] нет default-deny (пустая политика Ingress и Egress) для {name_of(obj)}')
    for obj, labels, _spec in pod_templates(objs):
        wanted = {
            'omniboard-api': API_EGRESS_PORTS,
            'omniboard-migrate': MIGRATE_EGRESS_PORTS,
            TEST_POD_NAME: DNS_PORTS | {('TCP', API_PORT)},
        }.get(obj['metadata']['name'], set())
        if egress_ports_for(policies, labels) != wanted:
            errors.append(f'[C8] {name_of(obj)}: egress-порты {sorted(egress_ports_for(policies, labels))}, нужно {sorted(wanted)}')
    if stage == 'migrations' and not any(
        selects(p, labels) and 'Ingress' in p['spec'].get('policyTypes', [])
        for p in policies for _obj, labels, _spec in pod_templates(objs)
    ):
        errors.append('[C8] политика миграций не закрывает входящий трафик')

def check_ingress_access(objs, errors):
    """Каждый под принимает трафик только на свой порт и только от Ingress-контроллера или пода пробы."""
    policies = [o for o in objs if o['kind'] == 'NetworkPolicy']
    for obj, labels, pod_spec in pod_templates(objs):
        if not pod_spec['containers'][0].get('ports'):
            continue
        port = pod_spec['containers'][0]['ports'][0]['containerPort']
        rules = [
            rule for p in policies
            if selects(p, labels) for rule in p['spec'].get('ingress') or []
        ]
        if not any(('TCP', port) in rule_ports([rule]) and rule['from'] for rule in rules):
            errors.append(f'[C8] {name_of(obj)}: нет разрешения входящего трафика на порт {port}')
        if any('namespaceSelector' not in peer and 'podSelector' not in peer for r in rules for peer in r['from']):
            errors.append(f'[C8] {name_of(obj)}: источник входящего трафика не ограничен селектором')

def ingress_paths(ingress):
    return [
        (rule.get('host'), path['path'], path['backend']['service']['name'])
        for rule in ingress['spec'].get('rules', [])
        for path in (rule.get('http') or {}).get('paths', [])
    ]

def is_minion(ingress):
    return ingress['metadata'].get('annotations', {}).get('nginx.org/mergeable-ingress-type') == 'minion'

def websocket_errors(ingresses, hosts):
    sockets = [i for i in ingresses if any(path == WEBSOCKET_PATH for _h, path, _s in ingress_paths(i))]
    if len(sockets) != 1:
        return [f'[A6] Ingress для {WEBSOCKET_PATH} должен быть один, найдено {len(sockets)}']
    ingress = sockets[0]
    annotations = ingress['metadata'].get('annotations', {})
    errors = []
    if {path for _h, path, _s in ingress_paths(ingress)} != {WEBSOCKET_PATH}:
        errors.append('[A6] WebSocket-Ingress обслуживает не только /socket.io/')
    if {h for h, _p, _s in ingress_paths(ingress)} != {hosts['api']}:
        errors.append('[A6] WebSocket-Ingress не на хосте API')
    for key in ('nginx.org/proxy-read-timeout', 'nginx.org/proxy-send-timeout'):
        if annotations.get(key) != WEBSOCKET_TIMEOUT:
            errors.append(f'[A6] у WebSocket-Ingress {key} != {WEBSOCKET_TIMEOUT}')
    if annotations.get('nginx.org/websocket-services') != 'omniboard-api':
        errors.append('[A6] у WebSocket-Ingress нет nginx.org/websocket-services: omniboard-api')
    for other in (i for i in ingresses if i is not ingress):
        if any('timeout' in key for key in other['metadata'].get('annotations', {})):
            errors.append(f'[C10] {name_of(other)}: таймауты заданы не только на WebSocket-Ingress')
    return errors

def ingress_hygiene_errors(ingresses):
    errors = []
    for ingress in ingresses:
        annotations = ingress['metadata'].get('annotations', {})
        if not ingress['spec'].get('ingressClassName'):
            errors.append(f'[A3] {name_of(ingress)}: нет ingressClassName')
        if any(AFFINITY_RE.search(f'{k}={v}') for k, v in annotations.items()):
            errors.append(f'[C10] {name_of(ingress)}: аннотации affinity запрещены')
        if not is_minion(ingress) and 'nginx.org/client-max-body-size' not in annotations:
            errors.append(f'[C10] {name_of(ingress)}: не ограничен размер тела запроса')
    return errors

def routing_errors(ingresses, hosts):
    expected = {
        (hosts['workspace'], '/', 'omniboard-workspace'),
        (hosts['admin'], '/', 'omniboard-admin'),
        (hosts['api'], '/', 'omniboard-api'),
        (hosts['api'], WEBSOCKET_PATH, 'omniboard-api'),
    }
    actual = {route for i in ingresses for route in ingress_paths(i)}
    if actual != expected:
        return [f'[A6] маршруты Ingress {sorted(actual)} != ожидаемых {sorted(expected)}']
    return []

def tls_errors(ingresses, env, hosts):
    covered = {
        host: tls.get('secretName')
        for ingress in ingresses for tls in ingress['spec'].get('tls', []) for host in tls.get('hosts', [])
    }
    if env != 'prod':
        return []
    wanted = {hosts['workspace'], hosts['admin'], hosts['api']}
    errors = [f'[A3] prod: у хоста {h} нет TLS с secretName' for h in sorted(wanted) if not covered.get(h)]
    return errors + [f'[A3] {name_of(i)}: minion не может держать TLS' for i in ingresses if is_minion(i) and i['spec'].get('tls')]

def check_ingresses(objs, env, errors):
    hosts = HOSTS[env]
    ingresses = [o for o in objs if o['kind'] == 'Ingress']
    errors += ingress_hygiene_errors(ingresses)
    errors += routing_errors(ingresses, hosts)
    errors += websocket_errors(ingresses, hosts)
    errors += tls_errors(ingresses, env, hosts)

def check_config(objs, env, errors):
    hosts = HOSTS[env]
    config = next((o.get('data', {}) for o in objs if o['kind'] == 'ConfigMap'), {})
    expected = {
        'NODE_ENV': 'production',
        'API_HOST': '0.0.0.0',
        'API_PORT': str(API_PORT),
        'API_PUBLIC_ORIGIN': f"{hosts['scheme']}://{hosts['api']}",
    }
    for key, value in expected.items():
        if config.get(key) != value:
            errors.append(f'[A3] ConfigMap {key}={config.get(key)!r}, ожидалось {value!r}')
    origins = set(config.get('AUTH_ALLOWED_ORIGINS', '').split(','))
    if origins != {f"{hosts['scheme']}://{hosts['workspace']}", f"{hosts['scheme']}://{hosts['admin']}"}:
        errors.append(f'[A3] AUTH_ALLOWED_ORIGINS {sorted(origins)} не совпадают с хостами клиентов')
    if not config.get('HEALTH_LIMIT_PER_MINUTE', '').isdigit() or int(config['HEALTH_LIMIT_PER_MINUTE']) < MIN_HEALTH_LIMIT_PER_MINUTE:
        errors.append(f'[A3] ConfigMap HEALTH_LIMIT_PER_MINUTE меньше {MIN_HEALTH_LIMIT_PER_MINUTE}: пробы реплик на одном узле исчерпают лимит')
    if env == 'prod' and config.get('API_DOCS') != 'false':
        errors.append('[A3] prod: API_DOCS должен быть false')

def split_subcharts(objs, errors):
    """Объекты подчартов Bitnami (их проверяет только kubeconform) отделяются; чужих объектов быть не должно."""
    own, foreign = [], []
    for obj in objs:
        labels = obj['metadata'].get('labels', {})
        if labels.get(PART_OF_LABEL) == 'omniboard':
            own.append(obj)
        elif labels.get(APP_LABEL) in SUBCHART_NAMES:
            foreign.append(obj)
        else:
            errors.append(f'[C7] {name_of(obj)}: нет метки {PART_OF_LABEL}=omniboard и это не подчарт Bitnami')
    return own, foreign

def hook_errors(objs, subcharts):
    """C11: Job миграций — hook до выкатки; его SA и Secret — hook'и с меньшим weight (при подчарте — обычные ресурсы); ConfigMap ему не нужен."""
    jobs = [o for o in objs if o['kind'] == 'Job']
    if len(jobs) != 1:
        return ['[C11] ожидается ровно один Job миграций']
    job = jobs[0]
    annotations = job['metadata'].get('annotations', {})
    events = hook_events(job)
    wanted = {'pre-upgrade', 'post-install' if subcharts else 'pre-install'}
    errors = []
    if events != wanted:
        errors.append(f'[C11] hook Job {sorted(events)} != {sorted(wanted)}')
    if set(annotations.get(HOOK_DELETE_ANNOTATION, '').split(',')) != MIGRATE_DELETE_POLICY:
        errors.append(f'[C11] hook-delete-policy Job должна быть {sorted(MIGRATE_DELETE_POLICY)}')
    weight = int(annotations.get(HOOK_WEIGHT_ANNOTATION, 0))
    spec = job['spec']['template']['spec']
    if spec['containers'][0].get('envFrom') or any('configMapKeyRef' in (e.get('valueFrom') or {}) for e in spec['containers'][0].get('env', [])):
        errors.append('[C11] Job миграций использует ConfigMap, которого нет на момент hook')
    needed = [spec['serviceAccountName'], *[o['metadata']['name'] for o in objs if o['kind'] == 'Secret']]
    for obj in objs:
        if obj['kind'] in ('ServiceAccount', 'Secret') and obj['metadata']['name'] in needed:
            support = obj['metadata'].get('annotations', {})
            if subcharts:
                if hook_events(obj):
                    errors.append(f'[C11] {name_of(obj)}: при подчарте нужен обычный ресурс, не hook (Deployment API читает его при --wait)')
                continue
            if hook_events(obj) != events or int(support.get(HOOK_WEIGHT_ANNOTATION, 0)) >= weight:
                errors.append(f'[C11] {name_of(obj)}: нужен hook тех же событий с weight меньше, чем у Job')
            if 'before-hook-creation' not in support.get(HOOK_DELETE_ANNOTATION, ''):
                errors.append(f'[C11] {name_of(obj)}: нет before-hook-creation, повторный upgrade упадёт на «already exists»')
    return errors

def test_pod_errors(objs):
    """A5: helm test — под на /health Service API, с меткой пробы, образ по digest."""
    pods = [o for o in objs if o['kind'] == 'Pod']
    if len(pods) != 1 or pods[0]['metadata']['name'] != TEST_POD_NAME:
        return [f'[A5] ожидается один Pod {TEST_POD_NAME}']
    pod = pods[0]
    errors = []
    if hook_events(pod) != {'test'}:
        errors.append('[A5] helm test: нет hook test')
    if pod['metadata']['labels'].get(PROBE_LABEL) != 'true':
        errors.append(f'[C8] helm test: нет метки {PROBE_LABEL}')
    container = pod['spec']['containers'][0]
    if f'http://omniboard-api:{API_PORT}/health' not in container.get('args', []):
        errors.append('[A5] helm test ходит не на http://omniboard-api:порт/health')
    if '--fail' not in container.get('args', []):
        errors.append('[A5] helm test без --fail: код ответа не влияет на результат')
    if '@sha256:' not in container['image']:
        errors.append('[A3] образ helm test не закреплён по digest')
    return errors

def check_helm(objs, errors, subcharts):
    errors += hook_errors(objs, subcharts)
    errors += test_pod_errors(objs)

def check(objs, stage, env, helm=False, allow_secret=False, require_digest=False, require_pinned=False):
    errors = []
    subcharts = False
    if helm:
        objs, foreign = split_subcharts(objs, errors)
        subcharts = bool(foreign)
        stage = 'app'
    check_kinds(objs, errors, allow_secret, subcharts)
    check_config_maps(objs, errors)
    check_pods(objs, errors, require_pinned, require_digest)
    check_references(objs, errors)
    check_network_policies(objs, stage, env, errors)
    if stage == 'migrations':
        check_job(objs, errors)
        return errors
    check_probes(objs, errors)
    check_deployments(objs, env, errors)
    check_scaling(objs, env, errors)
    check_services(objs, errors)
    check_ingress_access(objs, errors)
    check_ingresses(objs, env, errors)
    check_config(objs, env, errors)
    if helm:
        check_job(objs, errors)
        check_helm(objs, errors, subcharts)
    return errors

def check_secret_example(path):
    """Шаблон Secret описывает ключи, но не содержит ни одного значения."""
    errors = []
    docs = load_objects(path)
    if len(docs) != 1 or docs[0].get('kind') != 'Secret' or docs[0]['metadata']['name'] != API_SECRET_NAME:
        return [f'[C7] {path}: ожидается один Secret {API_SECRET_NAME}']
    if 'data' in docs[0]:
        errors.append(f'[C7] {path}: data запрещён, значения не коммитятся')
    for key, value in (docs[0].get('stringData') or {}).items():
        if value != '':
            errors.append(f'[C7] {path}: у ключа {key} есть значение')
    if not docs[0].get('stringData'):
        errors.append(f'[C7] {path}: нет ключей')
    return errors

def main(argv):
    parser = argparse.ArgumentParser()
    parser.add_argument('--stage', choices=('app', 'migrations'))
    parser.add_argument('--env', choices=sorted(HOSTS))
    parser.add_argument('--helm', action='store_true', help='рендер helm template целиком (приложение, hook, test)')
    parser.add_argument('--allow-secret', action='store_true', help='Secret-hook допустим (secrets.create=true, значения CI)')
    parser.add_argument('--require-digest', action='store_true', help='образы omniboard/… только с настоящим @sha256 (релизный рендер, заглушка не проходит)')
    parser.add_argument('--require-pinned', action='store_true', help='образы omniboard/… с @sha256, допустима заглушка REPLACE_AT_RELEASE (рендер prod в CI)')
    parser.add_argument('--secret-name', action='append', default=[], help='ещё одно допустимое имя Secret в secretKeyRef')
    parser.add_argument('--secret-example')
    parser.add_argument('rendered', nargs='?')
    args = parser.parse_args(argv)
    if args.secret_example:
        errors = check_secret_example(args.secret_example)
        for error in errors:
            print(f'FAIL {error}', file=sys.stderr)
        return 1 if errors else 0
    if not ((args.stage or args.helm) and args.env and args.rendered):
        parser.error('нужны --stage или --helm, --env и файл рендера')
    secret_names.update(args.secret_name)
    errors = check(load_objects(args.rendered), args.stage, args.env, args.helm, args.allow_secret, args.require_digest, args.require_pinned)
    for error in errors:
        print(f'FAIL {error}', file=sys.stderr)
    if errors:
        return 1
    print(f'ok   {args.rendered}: {"helm" if args.helm else args.stage}/{args.env}, нарушений нет')
    return 0

if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
