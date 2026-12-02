import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../../src/app.module.js';
import { APP_CONFIG, type AppConfig } from '../../../src/infrastructure/config/app-config.js';
import type { PrismaClient } from '../../../src/infrastructure/prisma/generated/client.js';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../../src/infrastructure/redis/redis-client.token.js';
import { PRISMA_CLIENT } from '../../../src/infrastructure/prisma/prisma-client.provider.js';
import { configureRealtimeApp } from '../../../src/infrastructure/realtime/configure-realtime-app.js';
import { configureHttpApp } from '../../../src/presentation/http/configure-http-app.js';
import { TEST_AUTH_ENV } from './test-auth-env.js';

const UNUSED_API_PORT = '3000';
const LOOPBACK_HOST = '127.0.0.1';

const HIGH_LIMIT = '100000';
const HIGH_LIMIT_ENV = {
  LOGIN_LIMIT_PER_IP: HIGH_LIMIT,
  LOGIN_LIMIT_PER_EMAIL: HIGH_LIMIT,
  HEALTH_LIMIT_PER_MINUTE: HIGH_LIMIT,
  WEBHOOK_LIMIT_PER_MINUTE: HIGH_LIMIT,
} as const;

/** Waits for the Redis connection: the client has no offline queue, so earlier commands fail. */
async function waitUntilRedisReady(client: Redis): Promise<void> {
  if (client.status === 'ready') return;
  await new Promise<void>((resolve) => client.once('ready', resolve));
}

export interface ApiTestAppOptions {
  readonly docsEnabled?: boolean;
  /** Listens on an ephemeral port (`0`) so that Socket.IO clients can connect; see `baseUrl`. */
  readonly listen?: boolean;
  /** Environment keys that override the test app defaults, e.g. low limits or `TRUST_PROXY`. */
  readonly env?: Readonly<Record<string, string>>;
  /** Replaces providers (clock, hasher, limiter) before the module is compiled. */
  readonly overrides?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

export interface ApiTestApp {
  readonly app: NestExpressApplication;
  readonly server: Server;
  readonly prisma: PrismaClient;
  readonly config: AppConfig;
  /** `http://127.0.0.1:<port>` of a listening app; `undefined` if `listen` was not set. */
  readonly baseUrl: string | undefined;
}

/**
 * The whole application (`AppModule`, real PostgreSQL and Redis from `DATABASE_URL` and
 * `REDIS_URL`) set up by the same `configureHttpApp` as production.
 */
export async function createApiTestApp(options: ApiTestAppOptions = {}): Promise<ApiTestApp> {
  Object.assign(process.env, {
    ...TEST_AUTH_ENV,
    NODE_ENV: 'test',
    API_PORT: UNUSED_API_PORT,
    ...HIGH_LIMIT_ENV,
    ...options.env,
  });
  const builder = Test.createTestingModule({ imports: [AppModule] });
  const moduleRef = await (options.overrides?.(builder) ?? builder).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  const config = moduleRef.get<AppConfig>(APP_CONFIG);
  configureHttpApp(app, { docsEnabled: options.docsEnabled ?? false, config });
  configureRealtimeApp(app, config);
  let baseUrl: string | undefined;
  if (options.listen === true) {
    await app.listen(0, LOOPBACK_HOST);
    baseUrl = await app.getUrl();
  } else {
    await app.init();
  }
  await waitUntilRedisReady(app.get<Redis>(REDIS_CLIENT));
  return {
    app,
    server: app.getHttpServer(),
    prisma: app.get<PrismaClient>(PRISMA_CLIENT),
    config,
    baseUrl,
  };
}
