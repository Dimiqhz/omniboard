import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { parseAppConfig } from '../../../src/infrastructure/config/app-config.js';
import { configureHttpApp } from '../../../src/presentation/http/configure-http-app.js';
import { HttpProbeController } from './http-probe.controller.js';
import { TEST_AUTH_ENV } from './test-auth-env.js';

/** App with only the probe routes, set up by the same `configureHttpApp` as production. */
export async function createHttpTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HttpProbeController],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  const config = parseAppConfig({
    ...TEST_AUTH_ENV,
    NODE_ENV: 'test',
    API_PORT: '3000',
    DATABASE_URL: 'postgresql://unused@127.0.0.1:5432/unused',
    REDIS_URL: 'redis://127.0.0.1:6379',
  });
  configureHttpApp(app, { docsEnabled: false, config });
  await app.init();
  return app;
}
