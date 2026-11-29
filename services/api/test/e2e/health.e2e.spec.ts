import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@omniboard/contracts';
import type { Redis } from 'ioredis';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { APP_CONFIG, parseAppConfig } from '../../src/infrastructure/config/app-config.js';
import { RedisHealthProbe } from '../../src/infrastructure/redis/redis-health-probe.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis.module.js';
import { TEST_AUTH_ENV } from './support/test-auth-env.js';

const LEAKED_ERROR_TEXT = 'connect ECONNREFUSED redis://:pw@10.0.0.5:6379';

const HIGH_HEALTH_LIMIT = '100000';

const UNUSED_API_PORT = '3000';

function testConfig() {
  return parseAppConfig({
    ...TEST_AUTH_ENV,
    NODE_ENV: 'test',
    API_PORT: UNUSED_API_PORT,
    DATABASE_URL: process.env['DATABASE_URL'],
    REDIS_URL: process.env['REDIS_URL'],
    HEALTH_LIMIT_PER_MINUTE: HIGH_HEALTH_LIMIT,
  });
}

async function waitUntilReady(client: Redis): Promise<void> {
  if (client.status === 'ready') return;
  await new Promise<void>((resolve) => client.once('ready', resolve));
}

describe('GET /health (e2e)', () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  function serverOf(nestApp: INestApplication): Server {
    return nestApp.getHttpServer() as Server;
  }

  async function createApp(
    configure: (builder: ReturnType<typeof Test.createTestingModule>) => void = () => undefined,
  ): Promise<INestApplication> {
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(testConfig());
    configure(builder);
    const moduleRef = await builder.compile();
    const created = moduleRef.createNestApplication();
    created.useLogger(false);
    await created.init();
    await waitUntilReady(created.get<Redis>(REDIS_CLIENT));
    app = created;
    return created;
  }

  it('responds 200 with a body matching healthResponseSchema when dependencies are up', async () => {
    const server = serverOf(await createApp());

    const response = await request(server).get('/health');

    expect(response.status).toBe(200);
    expect(healthResponseSchema.parse(response.body)).toEqual({
      status: 'ok',
      checks: { postgres: 'up', redis: 'up' },
    });
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['strict-transport-security']).toBeDefined();
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('responds 503 with only up/down states when a probe fails', async () => {
    const failingApp = await createApp((builder) =>
      builder.overrideProvider(RedisHealthProbe).useValue({
        name: 'redis',
        check: () => Promise.reject(new Error(LEAKED_ERROR_TEXT)),
      }),
    );
    const server = serverOf(failingApp);

    const response = await request(server).get('/health');

    expect(response.status).toBe(503);
    expect(healthResponseSchema.parse(response.body)).toEqual({
      status: 'error',
      checks: { postgres: 'up', redis: 'down' },
    });
    expect(response.text).not.toMatch(/ECONNREFUSED|10\.0\.0\.5|pw@/);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
