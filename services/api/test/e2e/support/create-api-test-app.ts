import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../../src/app.module.js';
import type { PrismaClient } from '../../../src/infrastructure/prisma/generated/client.js';
import { PRISMA_CLIENT } from '../../../src/infrastructure/prisma/prisma-client.provider.js';
import {
  configureHttpApp,
  type HttpAppOptions,
} from '../../../src/presentation/http/configure-http-app.js';

const UNUSED_API_PORT = '3000';

export interface ApiTestApp {
  readonly app: NestExpressApplication;
  readonly server: Server;
  readonly prisma: PrismaClient;
}

/**
 * The whole application (`AppModule`, real PostgreSQL and Redis from `DATABASE_URL` and
 * `REDIS_URL`) set up by the same `configureHttpApp` as production.
 */
export async function createApiTestApp(
  options: HttpAppOptions = { docsEnabled: false },
): Promise<ApiTestApp> {
  Object.assign(process.env, { NODE_ENV: 'test', API_PORT: UNUSED_API_PORT });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(false);
  configureHttpApp(app, options);
  await app.init();
  return {
    app,
    server: app.getHttpServer(),
    prisma: app.get<PrismaClient>(PRISMA_CLIENT),
  };
}

/** Seeds a project in its own organization, isolating each spec file's data. */
export async function seedProject(prisma: PrismaClient): Promise<{ projectId: string }> {
  const organization = await prisma.organization.create({
    data: { name: 'Организация', slug: `e2e-${randomUUID()}` },
  });
  const project = await prisma.project.create({
    data: { organizationId: organization.id, key: 'E2E', name: 'Проект' },
  });
  return { projectId: project.id };
}
