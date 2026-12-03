import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { apiErrorBodySchema, healthResponseSchema } from '@omniboard/contracts';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startApi } from '../../src/bootstrap.js';
import type { PrismaClient } from '../../src/infrastructure/prisma/generated/client.js';
import { PRISMA_CLIENT } from '../../src/infrastructure/prisma/prisma-client.provider.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import { JSON_BODY_LIMIT_BYTES } from '../../src/presentation/http/configure-http-app.js';
import { errorCodeOf } from './support/error-code.js';
import { createBoard } from './support/kanban-requests.js';
import { seedWorkspace } from './support/workspace-fixtures.js';
import { TEST_AUTH_ENV } from './support/test-auth-env.js';

const UNUSED_API_PORT = '3000';

describe('API startup (e2e)', () => {
  let app: NestExpressApplication | undefined;
  let baseUrl = '';

  beforeAll(async () => {
    const env = {
      ...TEST_AUTH_ENV,
      NODE_ENV: 'test',
      API_PORT: UNUSED_API_PORT,
      DATABASE_URL: process.env['DATABASE_URL'],
      REDIS_URL: process.env['REDIS_URL'],
    };
    Object.assign(process.env, env);

    const started = await startApi(env, process.stderr, { listenPort: 0 });
    if (started === undefined)
      throw new Error('The API did not start: the configuration was refused.');
    app = started;

    const address = started.getHttpServer().address();
    if (typeof address !== 'object' || address === null) {
      throw new Error('The API did not start listening on a TCP port.');
    }
    baseUrl = `http://127.0.0.1:${String(address.port)}`;

    const redis = started.get<Redis>(REDIS_CLIENT);
    if (redis.status !== 'ready') await once(redis, 'ready');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('starts on an ephemeral port and answers GET /health', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(healthResponseSchema.parse(await response.json()).status).toBe('ok');
  });

  it('refuses a request without an access token with 401 through the production setup', async () => {
    const response = await fetch(`${baseUrl}/boards/${randomUUID()}`);

    expect(response.status).toBe(401);
    expect(errorCodeOf(await response.json())).toBe('INVALID_SESSION');
  });

  it('translates a domain error into 404 NOT_FOUND through the production setup', async () => {
    if (app === undefined) throw new Error('The API is not started.');
    const running = {
      app,
      server: app.getHttpServer(),
      prisma: app.get<PrismaClient>(PRISMA_CLIENT),
    };
    const { owner, projectId } = await seedWorkspace(running);
    const board = await createBoard(owner.http, projectId);

    const response = await fetch(`${baseUrl}/boards/${board.id}/cards/${randomUUID()}`, {
      headers: { Authorization: `Bearer ${owner.accessToken}` },
    });

    expect(response.status).toBe(404);
    expect(apiErrorBodySchema.parse(await response.json()).error.code).toBe('NOT_FOUND');
  });

  it('rejects a body over the limit with 413 through the production setup', async () => {
    const response = await fetch(`${baseUrl}/projects/${randomUUID()}/boards`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'a'.repeat(JSON_BODY_LIMIT_BYTES) }),
    });

    expect(response.status).toBe(413);
  });
});
