import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { configureHttpApp } from '../../../src/presentation/http/configure-http-app.js';
import { HttpProbeController } from './http-probe.controller.js';

/** App with only the probe routes, set up by the same `configureHttpApp` as production. */
export async function createHttpTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    controllers: [HttpProbeController],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  configureHttpApp(app, { docsEnabled: false });
  await app.init();
  return app;
}
