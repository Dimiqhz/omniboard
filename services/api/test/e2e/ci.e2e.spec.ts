import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  apiErrorBodySchema,
  ciConnectionSchema,
  pipelinesResponseSchema,
  type CiConnection,
} from '@omniboard/contracts';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  jsonResponse,
  RecordingFetch,
} from '../../src/application/testing/recording-fetch.fake.js';
import { CI_FETCH } from '../../src/infrastructure/ci/ci-fetch.token.js';
import { ciRunsKey } from '../../src/infrastructure/redis/ci-cache-keys.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import { seedMember, seedRole } from './support/access-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import { seedWorkspace, type TestWorkspace } from './support/workspace-fixtures.js';

const GITHUB_TOKEN = 'ghp_e2e_token_value_0123456789';
const GITLAB_TOKEN = 'glpat-e2e-token-value-0123';
const GITHUB_SECRET = 'e2e-github-webhook-secret-0123456789';
const GITLAB_WEBHOOK_TOKEN = 'e2e-gitlab-webhook-token-0123456789';
const GITLAB_BASE_URL = 'https://gitlab.example.com';
const RATE_LIMITED_ADDRESS = '203.0.113.201';
const UNLIMITED_ADDRESS = '203.0.113.202';
const WEBHOOK_LIMIT = 3;
const BODY_LIMIT_BYTES = 100 * 1024;

const connectionPath = (projectId: string): string => `/projects/${projectId}/ci-connection`;
const pipelinesPath = (projectId: string): string => `/projects/${projectId}/pipelines`;

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(
      new URL(`../../src/infrastructure/ci/fixtures/${name}.json`, import.meta.url),
      'utf8',
    ),
  );
}

const githubSignature = (secret: string, body: string): string =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

/** Recorded provider responses; the provider answers 404 for any other path. */
function providerFixtures(url: URL): Response {
  if (url.host === 'api.github.com' && url.pathname === '/repos/acme/app/actions/runs') {
    return jsonResponse(fixture('github-actions-runs'));
  }
  if (url.host === 'gitlab.example.com' && url.pathname.endsWith('/pipelines')) {
    return jsonResponse(fixture('gitlab-pipelines'));
  }
  const detail = /\/pipelines\/(\d+)$/.exec(url.pathname)?.[1];
  if (url.host === 'gitlab.example.com' && detail !== undefined && detail !== '5001') {
    return jsonResponse(fixture(`gitlab-pipeline-${detail}`));
  }
  return new Response(`{"message":"not found; token ${GITHUB_TOKEN}"}`, { status: 404 });
}

describe('CI (e2e)', () => {
  let demo: ApiTestApp;
  let live: ApiTestApp;
  let closed: ApiTestApp;
  let limited: ApiTestApp;
  let redis: Redis;
  let providerFetch: RecordingFetch;
  let failing = false;

  beforeAll(async () => {
    providerFetch = new RecordingFetch((url) =>
      failing
        ? new Response(`upstream exploded: ${GITHUB_TOKEN} ${GITLAB_TOKEN}`, { status: 500 })
        : providerFixtures(url),
    );
    demo = await createApiTestApp({
      env: {
        GITHUB_TOKEN: '',
        GITLAB_TOKEN: '',
        GITHUB_WEBHOOK_SECRET: GITHUB_SECRET,
        GITLAB_WEBHOOK_TOKEN: GITLAB_WEBHOOK_TOKEN,
      },
    });
    live = await createApiTestApp({
      env: {
        GITHUB_TOKEN,
        GITLAB_TOKEN,
        GITLAB_BASE_URL,
        CI_ALLOWED_OWNERS: 'acme',
        GITHUB_WEBHOOK_SECRET: '',
        GITLAB_WEBHOOK_TOKEN: '',
      },
      overrides: (builder) => builder.overrideProvider(CI_FETCH).useValue(providerFetch.fetch),
    });
    closed = await createApiTestApp({
      env: {
        GITHUB_TOKEN: '',
        GITLAB_TOKEN: '',
        GITHUB_WEBHOOK_SECRET: '',
        GITLAB_WEBHOOK_TOKEN: '',
      },
    });
    limited = await createApiTestApp({
      env: {
        TRUST_PROXY: '1',
        WEBHOOK_LIMIT_PER_MINUTE: String(WEBHOOK_LIMIT),
        GITHUB_WEBHOOK_SECRET: GITHUB_SECRET,
        GITLAB_WEBHOOK_TOKEN: '',
      },
    });
    redis = demo.app.get<Redis>(REDIS_CLIENT);
    await redis.del(
      `ratelimit:webhook:ip:${RATE_LIMITED_ADDRESS}`,
      `ratelimit:webhook:ip:${UNLIMITED_ADDRESS}`,
    );
  });

  afterAll(async () => {
    await redis.del(
      `ratelimit:webhook:ip:${RATE_LIMITED_ADDRESS}`,
      `ratelimit:webhook:ip:${UNLIMITED_ADDRESS}`,
    );
    await demo.app.close();
    await live.app.close();
    await closed.app.close();
    await limited.app.close();
  });

  async function connect(
    workspace: TestWorkspace,
    body: { provider: string; repository: string },
  ): Promise<CiConnection> {
    const response = await workspace.owner.http.put(connectionPath(workspace.projectId)).send(body);
    expect(response.status).toBe(200);
    return ciConnectionSchema.parse(response.body);
  }

  async function seedNumberedCard(
    workspace: TestWorkspace,
    number: number,
    title: string,
    options: { archived?: boolean } = {},
  ): Promise<void> {
    await live.prisma.project.update({
      where: { id: workspace.projectId },
      data: { key: 'OMNI' },
    });
    const board = await createBoard(workspace.owner.http, workspace.projectId);
    const column = await createColumn(workspace.owner.http, board.id);
    const card = await createCard(workspace.owner.http, board.id, column.id, { title });
    await live.prisma.card.update({
      where: { id: card.id },
      data: { number, archivedAt: options.archived === true ? new Date() : null },
    });
  }

  describe('the connection of a project', () => {
    it('is created, read, replaced under the same id and removed', async () => {
      const workspace = await seedWorkspace(demo);

      const missing = await workspace.owner.http.get(connectionPath(workspace.projectId));
      expect(missing.status).toBe(404);
      expect(errorCodeOf(missing.body)).toBe('NOT_FOUND');

      const created = await connect(workspace, { provider: 'github', repository: 'acme/app' });
      expect(created).toMatchObject({ projectId: workspace.projectId, repository: 'acme/app' });
      const read = await workspace.owner.http.get(connectionPath(workspace.projectId));
      expect(ciConnectionSchema.parse(read.body)).toEqual(created);

      const replaced = await connect(workspace, {
        provider: 'gitlab',
        repository: 'acme/platform/api',
      });
      expect(replaced).toMatchObject({ id: created.id, provider: 'gitlab' });
      expect(
        await demo.prisma.ciConnection.count({ where: { projectId: workspace.projectId } }),
      ).toBe(1);

      const removed = await workspace.owner.http.delete(connectionPath(workspace.projectId));
      expect(removed.status).toBe(204);
      expect((await workspace.owner.http.get(connectionPath(workspace.projectId))).status).toBe(
        404,
      );
      expect((await workspace.owner.http.delete(connectionPath(workspace.projectId))).status).toBe(
        404,
      );
    });

    it.each([
      [
        'a GitHub path with three segments',
        { provider: 'github', repository: 'acme/platform/api' },
      ],
      ['a path with ..', { provider: 'github', repository: 'acme/..' }],
      ['a URL instead of a path', { provider: 'github', repository: 'https://evil.example/a/b' }],
      ['a path with a query', { provider: 'github', repository: 'acme/app?x=1' }],
      ['a GitLab path of one segment', { provider: 'gitlab', repository: 'acme' }],
      ['a GitLab path of seven segments', { provider: 'gitlab', repository: 'a/b/c/d/e/f/g' }],
      ['an unknown provider', { provider: 'bitbucket', repository: 'acme/app' }],
      ['an extra key', { provider: 'github', repository: 'acme/app', token: 'x' }],
      ['no repository', { provider: 'github' }],
    ])('refuses %s with 400 and stores nothing', async (_label, body) => {
      const workspace = await seedWorkspace(demo);

      const response = await workspace.owner.http
        .put(connectionPath(workspace.projectId))
        .send(body);

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
      expect(
        await demo.prisma.ciConnection.count({ where: { projectId: workspace.projectId } }),
      ).toBe(0);
    });

    it('refuses a malformed project id with 400', async () => {
      const workspace = await seedWorkspace(demo);

      const response = await workspace.owner.http.get('/projects/not-a-uuid/ci-connection');

      expect(response.status).toBe(400);
    });

    it('refuses a body over the 100 KiB limit with 413', async () => {
      const workspace = await seedWorkspace(demo);

      const response = await workspace.owner.http
        .put(connectionPath(workspace.projectId))
        .send({ provider: 'github', repository: 'a/'.padEnd(BODY_LIMIT_BYTES + 10, 'b') });

      expect(response.status).toBe(413);
    });

    it('is refused by the database itself for a path that is not valid for the provider', async () => {
      const workspace = await seedWorkspace(demo);
      const insert = (provider: 'github' | 'gitlab', repository: string) =>
        demo.prisma.ciConnection.create({
          data: { projectId: workspace.projectId, provider, repository },
        });

      await expect(insert('github', 'acme/..')).rejects.toThrow();
      await expect(insert('github', 'acme/app/extra')).rejects.toThrow();
      await expect(insert('github', 'acme/.')).rejects.toThrow();
      await expect(insert('gitlab', 'acme')).rejects.toThrow();
      await expect(insert('gitlab', 'a b/c')).rejects.toThrow();
      await expect(insert('gitlab', 'a/b/c/d/e/f/g')).rejects.toThrow();
      await expect(insert('gitlab', 'a/b/c/d/e/f')).resolves.toBeDefined();
    });

    it('goes away with its project', async () => {
      const workspace = await seedWorkspace(demo);
      await connect(workspace, { provider: 'github', repository: 'acme/app' });

      await demo.prisma.project.delete({ where: { id: workspace.projectId } });

      expect(
        await demo.prisma.ciConnection.count({ where: { projectId: workspace.projectId } }),
      ).toBe(0);
    });
  });

  describe('who may use it', () => {
    it('refuses an unauthenticated caller with 401 on every route', async () => {
      const workspace = await seedWorkspace(demo);
      const anonymous = request(demo.server);

      expect((await anonymous.get(connectionPath(workspace.projectId))).status).toBe(401);
      expect((await anonymous.put(connectionPath(workspace.projectId)).send({})).status).toBe(401);
      expect((await anonymous.delete(connectionPath(workspace.projectId))).status).toBe(401);
      expect((await anonymous.get(pipelinesPath(workspace.projectId))).status).toBe(401);
    });

    it('answers an owner of another organization with the same 403 on every route, and changes nothing (IDOR)', async () => {
      const mine = await seedWorkspace(demo);
      const other = await seedWorkspace(demo);
      const created = await connect(mine, { provider: 'github', repository: 'acme/app' });

      const attempts = [
        other.owner.http.get(connectionPath(mine.projectId)),
        other.owner.http
          .put(connectionPath(mine.projectId))
          .send({ provider: 'github', repository: 'evil/repo' }),
        other.owner.http.delete(connectionPath(mine.projectId)),
        other.owner.http.get(pipelinesPath(mine.projectId)),
      ];
      for (const response of await Promise.all(attempts)) {
        expect(response.status).toBe(403);
        expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
        expect(JSON.stringify(response.body)).not.toContain('acme/app');
      }
      const stored = await demo.prisma.ciConnection.findUniqueOrThrow({
        where: { projectId: mine.projectId },
      });
      expect(stored).toMatchObject({ id: created.id, repository: 'acme/app' });
    });

    it('lets owner and admin use it, and refuses member and viewer', async () => {
      const workspace = await seedWorkspace(demo);
      await connect(workspace, { provider: 'github', repository: 'acme/app' });
      const admin = await workspace.addMember('admin');
      const member = await workspace.addMember('member');
      const viewer = await workspace.addMember('viewer');

      expect((await admin.http.get(pipelinesPath(workspace.projectId))).status).toBe(200);
      expect((await admin.http.get(connectionPath(workspace.projectId))).status).toBe(200);
      for (const lower of [member, viewer]) {
        expect((await lower.http.get(connectionPath(workspace.projectId))).status).toBe(403);
        expect((await lower.http.get(pipelinesPath(workspace.projectId))).status).toBe(403);
        expect(
          (
            await lower.http
              .put(connectionPath(workspace.projectId))
              .send({ provider: 'github', repository: 'a/b' })
          ).status,
        ).toBe(403);
        expect((await lower.http.delete(connectionPath(workspace.projectId))).status).toBe(403);
      }
      expect(
        await demo.prisma.ciConnection.count({ where: { projectId: workspace.projectId } }),
      ).toBe(1);
    });

    it('lets a custom role with only ci:view read, and refuses it to change or remove', async () => {
      const workspace = await seedWorkspace(demo);
      await connect(workspace, { provider: 'github', repository: 'acme/app' });
      const roleId = await seedRole(demo, workspace.organizationId, 'Наблюдатель CI', ['ci:view']);
      const reader = await seedMember(demo, workspace, { role: 'member', customRoleId: roleId });

      expect((await reader.http.get(connectionPath(workspace.projectId))).status).toBe(200);
      expect((await reader.http.get(pipelinesPath(workspace.projectId))).status).toBe(200);
      expect(
        (
          await reader.http
            .put(connectionPath(workspace.projectId))
            .send({ provider: 'github', repository: 'a/b' })
        ).status,
      ).toBe(403);
      expect((await reader.http.delete(connectionPath(workspace.projectId))).status).toBe(403);
    });
  });

  describe('pipelines without a provider token (demo)', () => {
    it('answers up to 20 valid runs marked source "demo", with the card keys of the project', async () => {
      const workspace = await seedWorkspace(demo);
      await connect(workspace, { provider: 'github', repository: 'acme/app' });

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(response.status).toBe(200);
      const body = pipelinesResponseSchema.parse(response.body);
      expect(body.source).toBe('demo');
      expect(body.runs.length).toBeGreaterThan(0);
      expect(body.runs.length).toBeLessThanOrEqual(20);
      const keys = body.runs.flatMap((run) => run.cardKeys);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.every((key) => /^E2E-[1-9]\d*$/.test(key))).toBe(true);
    });

    it('answers 404 for a project without a connection', async () => {
      const workspace = await seedWorkspace(demo);

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(response.status).toBe(404);
    });

    it('serves the second read from Redis for at most 60 seconds, and drops it on a change of the connection', async () => {
      const workspace = await seedWorkspace(demo);
      const created = await connect(workspace, { provider: 'github', repository: 'acme/app' });
      const key = ciRunsKey(created.id) as string;

      const first = await workspace.owner.http.get(pipelinesPath(workspace.projectId));
      const ttl = await redis.ttl(key);
      const second = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(60);
      expect((second.body as { fetchedAt: string }).fetchedAt).toBe(
        (first.body as { fetchedAt: string }).fetchedAt,
      );

      await connect(workspace, { provider: 'github', repository: 'acme/other' });
      expect(await redis.exists(key)).toBe(0);
      await workspace.owner.http.get(pipelinesPath(workspace.projectId));
      expect(await redis.exists(key)).toBe(1);

      await workspace.owner.http.delete(connectionPath(workspace.projectId));
      expect(await redis.exists(key)).toBe(0);
    });

    it('ignores a poisoned cache value and answers from the source', async () => {
      const workspace = await seedWorkspace(demo);
      const created = await connect(workspace, { provider: 'github', repository: 'acme/app' });
      await redis.set(ciRunsKey(created.id) as string, '{"runs":[{"status":"hacked"}]}', 'EX', 60);

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(response.status).toBe(200);
      expect(pipelinesResponseSchema.parse(response.body).source).toBe('demo');
    });
  });

  describe('pipelines from the providers (recorded responses)', () => {
    it.each([
      ['GitHub', { provider: 'github', repository: 'rival/secret' }],
      ['GitLab', { provider: 'gitlab', repository: 'rival/team/secret' }],
    ])(
      'refuses a %s repository of an owner outside the allow-list and stores nothing',
      async (_label, body) => {
        const workspace = await seedWorkspace(live);
        const before = providerFetch.requests.length;

        const response = await workspace.owner.http
          .put(connectionPath(workspace.projectId))
          .send(body);

        expect(response.status).toBe(422);
        expect(errorCodeOf(response.body)).toBe('CI_REPOSITORY_NOT_ALLOWED');
        expect(
          await live.prisma.ciConnection.count({ where: { projectId: workspace.projectId } }),
        ).toBe(0);
        expect(providerFetch.requests.length).toBe(before);
      },
    );

    it('reads a repository of the allow-list whatever the case of its owner', async () => {
      const workspace = await seedWorkspace(live);

      const connection = await connect(workspace, { provider: 'github', repository: 'ACME/app' });

      expect(connection.repository).toBe('ACME/app');
    });

    it('answers GitHub runs with the token sent only in Authorization', async () => {
      const workspace = await seedWorkspace(live);
      await connect(workspace, { provider: 'github', repository: 'acme/app' });
      const before = providerFetch.requests.length;

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(response.status).toBe(200);
      const body = pipelinesResponseSchema.parse(response.body);
      expect(body.source).toBe('github');
      expect(body.runs.map((run) => run.status)).toEqual([
        'running',
        'queued',
        'success',
        'failed',
        'canceled',
      ]);
      expect(body.runs.every((run) => run.cardKeys.length === 0)).toBe(true);
      expect(JSON.stringify(response.body)).not.toContain(GITHUB_TOKEN);
      const sent = providerFetch.requests.slice(before);
      expect(sent).toHaveLength(1);
      expect(sent[0]?.url.href).toBe(
        'https://api.github.com/repos/acme/app/actions/runs?per_page=20',
      );
      expect(providerFetch.header(before, 'authorization')).toBe(`Bearer ${GITHUB_TOKEN}`);
    });

    it('answers GitLab pipelines from the configured host', async () => {
      const workspace = await seedWorkspace(live);
      await connect(workspace, { provider: 'gitlab', repository: 'acme/platform/api' });

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(response.status).toBe(200);
      const body = pipelinesResponseSchema.parse(response.body);
      expect(body.source).toBe('gitlab');
      expect(body.runs.map((run) => run.id)).toEqual(['5004', '5003', '5002', '5001']);
      expect(JSON.stringify(response.body)).not.toContain(GITLAB_TOKEN);
    });

    it('links a run to the keys of the project written in its branch or message', async () => {
      const workspace = await seedWorkspace(live);
      await live.prisma.project.update({
        where: { id: workspace.projectId },
        data: { key: 'OMNI' },
      });
      await connect(workspace, { provider: 'github', repository: 'acme/app' });

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      const runs = pipelinesResponseSchema.parse(response.body).runs;
      expect(runs.map((run) => run.cardKeys)).toEqual([
        ['OMNI-142'],
        [],
        ['OMNI-7'],
        ['OMNI-7'],
        [],
      ]);
    });

    it('names the cards of the project behind the keys of a run', async () => {
      const workspace = await seedWorkspace(live);
      await seedNumberedCard(workspace, 142, 'Добавить вход по SSO');
      await seedNumberedCard(workspace, 7, 'Исправить выход из сессии');
      await connect(workspace, { provider: 'github', repository: 'acme/app' });

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      const runs = pipelinesResponseSchema.parse(response.body).runs;
      expect(runs.map((run) => run.cards.map((card) => card.title))).toEqual([
        ['Добавить вход по SSO'],
        [],
        ['Исправить выход из сессии'],
        ['Исправить выход из сессии'],
        [],
      ]);
    });

    it('does not name a card of another project or an archived card', async () => {
      const workspace = await seedWorkspace(live);
      const stranger = await seedWorkspace(live);
      await seedNumberedCard(stranger, 142, 'Чужая карточка');
      await seedNumberedCard(workspace, 7, 'Архивная карточка', { archived: true });
      await connect(workspace, { provider: 'github', repository: 'acme/app' });

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      const runs = pipelinesResponseSchema.parse(response.body).runs;
      expect(runs.map((run) => run.cardKeys)).toEqual([
        ['OMNI-142'],
        [],
        ['OMNI-7'],
        ['OMNI-7'],
        [],
      ]);
      expect(runs.every((run) => run.cards.length === 0)).toBe(true);
    });

    it('answers 502 CI_PROVIDER_UNAVAILABLE without the provider text or a token, and caches nothing', async () => {
      const workspace = await seedWorkspace(live);
      const created = await connect(workspace, { provider: 'github', repository: 'acme/app' });
      failing = true;
      try {
        const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

        expect(response.status).toBe(502);
        expect(apiErrorBodySchema.parse(response.body).error.code).toBe('CI_PROVIDER_UNAVAILABLE');
        const text = JSON.stringify(response.body);
        expect(text).not.toContain('exploded');
        expect(text).not.toContain(GITHUB_TOKEN);
        expect(text).not.toContain(GITLAB_TOKEN);
        expect(await redis.exists(ciRunsKey(created.id) as string)).toBe(0);
      } finally {
        failing = false;
      }
    });

    it('answers 502 when the provider has no such repository', async () => {
      const workspace = await seedWorkspace(live);
      await connect(workspace, { provider: 'github', repository: 'acme/missing' });

      const response = await workspace.owner.http.get(pipelinesPath(workspace.projectId));

      expect(response.status).toBe(502);
      expect(JSON.stringify(response.body)).not.toContain(GITHUB_TOKEN);
    });
  });

  describe('webhooks', () => {
    const webhook = (api: ApiTestApp, provider: 'github' | 'gitlab', connectionId: string) =>
      request(api.server).post(`/webhooks/${provider}/${connectionId}`);

    async function cachedConnection(): Promise<{ id: string; key: string }> {
      const workspace = await seedWorkspace(demo);
      const created = await connect(workspace, { provider: 'github', repository: 'acme/app' });
      await workspace.owner.http.get(pipelinesPath(workspace.projectId));
      const key = ciRunsKey(created.id) as string;
      expect(await redis.exists(key)).toBe(1);
      return { id: created.id, key };
    }

    it('accepts a GitHub delivery signed over its raw bytes and drops the cached runs', async () => {
      const { id, key } = await cachedConnection();
      const body = '{ "action":"completed",\n  "workflow_run": {"id": 1} }';

      const response = await webhook(demo, 'github', id)
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);

      expect(response.status).toBe(202);
      expect(await redis.exists(key)).toBe(0);
    });

    it('accepts a GitHub delivery for a connection that does not exist, and says nothing of it', async () => {
      const body = '{}';

      const response = await webhook(demo, 'github', randomUUID())
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);

      expect(response.status).toBe(202);
    });

    it('drops the key when the connection id is written in upper case', async () => {
      const { id, key } = await cachedConnection();
      const body = '{}';

      const response = await webhook(demo, 'github', id.toUpperCase())
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);

      expect(response.status).toBe(202);
      expect(await redis.exists(key)).toBe(0);
    });

    it.each([
      ['no signature', {}],
      ['an empty signature', { 'X-Hub-Signature-256': '' }],
      [
        'a signature under another secret',
        { 'X-Hub-Signature-256': githubSignature('another-secret-0123456789', '{}') },
      ],
      [
        'a signature of another body',
        { 'X-Hub-Signature-256': githubSignature(GITHUB_SECRET, '{"a":1}') },
      ],
      ['a signature that is not hex', { 'X-Hub-Signature-256': 'sha256=zzzz' }],
    ])(
      'refuses a GitHub delivery with %s with the same 401 and leaves the cache',
      async (_label, headers) => {
        const { id, key } = await cachedConnection();

        const response = await webhook(demo, 'github', id)
          .set('Content-Type', 'application/json')
          .set(headers)
          .send('{}');

        expect(response.status).toBe(401);
        expect(errorCodeOf(response.body)).toBe('WEBHOOK_SIGNATURE_INVALID');
        expect(await redis.exists(key)).toBe(1);
      },
    );

    it('refuses a GitHub delivery with no JSON content type: there are no raw bytes to check', async () => {
      const { id, key } = await cachedConnection();
      const body = 'payload=%7B%7D';

      const response = await webhook(demo, 'github', id)
        .set('Content-Type', 'application/x-www-form-urlencoded')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);

      expect(response.status).toBe(401);
      expect(await redis.exists(key)).toBe(1);
    });

    it('checks the signature before the connection id: a bad id with a bad signature is 401, with a good one 400', async () => {
      const body = '{}';

      const forged = await webhook(demo, 'github', 'not-a-uuid')
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', 'sha256=00')
        .send(body);
      const signed = await webhook(demo, 'github', 'not-a-uuid')
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);

      expect(forged.status).toBe(401);
      expect(signed.status).toBe(400);
    });

    it('keeps the 100 KiB body limit: a larger delivery is 413 before any signature check', async () => {
      const body = JSON.stringify({ padding: 'x'.repeat(BODY_LIMIT_BYTES) });

      const response = await webhook(demo, 'github', randomUUID())
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);

      expect(response.status).toBe(413);
    });

    it('accepts a GitLab delivery with the right token and drops the cached runs', async () => {
      const { id, key } = await cachedConnection();

      const response = await webhook(demo, 'gitlab', id)
        .set('X-Gitlab-Token', GITLAB_WEBHOOK_TOKEN)
        .send({ object_kind: 'pipeline' });

      expect(response.status).toBe(202);
      expect(await redis.exists(key)).toBe(0);
    });

    it.each([
      ['no token', {}],
      ['an empty token', { 'X-Gitlab-Token': '' }],
      ['a wrong token', { 'X-Gitlab-Token': 'wrong-token-of-similar-length-0123456' }],
      ['a prefix of the token', { 'X-Gitlab-Token': GITLAB_WEBHOOK_TOKEN.slice(0, -1) }],
    ])(
      'refuses a GitLab delivery with %s with 401 and leaves the cache',
      async (_label, headers) => {
        const { id, key } = await cachedConnection();

        const response = await webhook(demo, 'gitlab', id).set(headers).send({});

        expect(response.status).toBe(401);
        expect(errorCodeOf(response.body)).toBe('WEBHOOK_SIGNATURE_INVALID');
        expect(await redis.exists(key)).toBe(1);
      },
    );

    it('is disabled with 404 for a provider whose secret is not set, even for a valid-looking delivery', async () => {
      const body = '{}';

      const github = await webhook(closed, 'github', randomUUID())
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', githubSignature(GITHUB_SECRET, body))
        .send(body);
      const gitlab = await webhook(closed, 'gitlab', randomUUID())
        .set('X-Gitlab-Token', GITLAB_WEBHOOK_TOKEN)
        .send({});
      const unsignedWhereOnlyOneIsSet = await webhook(limited, 'gitlab', randomUUID())
        .set('X-Forwarded-For', UNLIMITED_ADDRESS)
        .set('X-Gitlab-Token', GITLAB_WEBHOOK_TOKEN)
        .send({});

      expect(github.status).toBe(404);
      expect(gitlab.status).toBe(404);
      expect(unsignedWhereOnlyOneIsSet.status).toBe(404);
    });

    it('limits deliveries per address: the next one after the limit is 429', async () => {
      const body = '{}';
      const deliver = async () =>
        webhook(limited, 'github', randomUUID())
          .set('X-Forwarded-For', RATE_LIMITED_ADDRESS)
          .set('Content-Type', 'application/json')
          .set('X-Hub-Signature-256', 'sha256=00')
          .send(body);

      const statuses: number[] = [];
      for (let attempt = 0; attempt <= WEBHOOK_LIMIT; attempt += 1) {
        statuses.push((await deliver()).status);
      }

      expect(statuses).toEqual([...Array.from({ length: WEBHOOK_LIMIT }, () => 401), 429]);
    });
  });
});
