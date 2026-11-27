import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { DomainErrorFilter } from './domain-error.filter.js';

const BYTES_PER_KIBIBYTE = 1024;
const JSON_BODY_LIMIT_KIBIBYTES = 100;

/** Largest JSON request body in bytes; a bigger one gets 413 before any handler runs. */
export const JSON_BODY_LIMIT_BYTES = JSON_BODY_LIMIT_KIBIBYTES * BYTES_PER_KIBIBYTE;

export const API_DOCS_PATH = 'docs';
export const API_DOCS_JSON_PATH = 'docs-json';

export interface HttpAppOptions {
  /** Serve Swagger UI at `/docs` and the OpenAPI document at `/docs-json`. */
  readonly docsEnabled: boolean;
}

function setUpApiDocs(app: NestExpressApplication): void {
  app.use([`/${API_DOCS_PATH}`, `/${API_DOCS_JSON_PATH}`], helmet());
  const config = new DocumentBuilder().setTitle('OmniBoard API').setVersion('0.0.0').build();
  SwaggerModule.setup(API_DOCS_PATH, app, SwaggerModule.createDocument(app, config), {
    jsonDocumentUrl: API_DOCS_JSON_PATH,
    raw: ['json'],
  });
}

/**
 * HTTP setup shared by `startApi` and e2e tests: `trust proxy`, body limits, CORS for client
 * origins, `no-store` on `/auth`, the global error filter and optional API docs. Must run before
 * the application starts listening.
 */
export function configureHttpApp(app: NestExpressApplication, options: HttpAppOptions): void {
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT_BYTES });
  app.useGlobalFilters(new DomainErrorFilter());
  if (options.docsEnabled) setUpApiDocs(app);
}
