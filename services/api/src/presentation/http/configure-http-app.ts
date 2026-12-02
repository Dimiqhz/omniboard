import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { RawBodyRequest } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import helmet from 'helmet';
import type { AppConfig } from '../../infrastructure/config/app-config.js';
import { DomainErrorFilter } from './domain-error.filter.js';

const BYTES_PER_KIBIBYTE = 1024;
const JSON_BODY_LIMIT_KIBIBYTES = 100;

/** Largest JSON request body in bytes; a bigger one gets 413 before any handler runs. */
export const JSON_BODY_LIMIT_BYTES = JSON_BODY_LIMIT_KIBIBYTES * BYTES_PER_KIBIBYTE;

const FORM_BODY_LIMIT_KIBIBYTES = 16;

/**
 * Largest form body (sign-in, registration) in bytes; a bigger one gets 413 before any handler
 * runs.
 */
export const FORM_BODY_LIMIT_BYTES = FORM_BODY_LIMIT_KIBIBYTES * BYTES_PER_KIBIBYTE;

const AUTH_PATH_PREFIX = '/auth';
const WEBHOOK_PATH_PREFIX = '/webhooks/';

export const API_DOCS_PATH = 'docs';
export const API_DOCS_JSON_PATH = 'docs-json';

export interface HttpAppOptions {
  /** Serve Swagger UI at `/docs` and the OpenAPI document at `/docs-json`. */
  readonly docsEnabled: boolean;
  /** The validated configuration keys that shape the HTTP edge. */
  readonly config: Pick<AppConfig, 'trustProxy' | 'authAllowedOrigins'>;
}

/** Forbids browser caches and intermediaries from storing tokens, cookies and the sign-in page. */
function setNoStore(_request: Request, response: Response, next: NextFunction): void {
  response.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * Keeps the raw bytes of webhook bodies, which the signature covers; other routes keep only the
 * parsed body. The buffer is at most {@link JSON_BODY_LIMIT_BYTES}.
 */
function keepRawBodyOfWebhooks(request: IncomingMessage, _response: unknown, body: Buffer): void {
  if (request.url?.startsWith(WEBHOOK_PATH_PREFIX) === true) {
    (request as RawBodyRequest<IncomingMessage>).rawBody = body;
  }
}

function setUpApiDocs(app: NestExpressApplication): void {
  app.use([`/${API_DOCS_PATH}`, `/${API_DOCS_JSON_PATH}`], helmet());
  const config = new DocumentBuilder()
    .setTitle('OmniBoard API')
    .setVersion('0.0.0')
    .addBearerAuth()
    .build();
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
  app.set('trust proxy', options.config.trustProxy);
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT_BYTES, verify: keepRawBodyOfWebhooks });
  app.useBodyParser('urlencoded', { limit: FORM_BODY_LIMIT_BYTES, extended: false });
  app.enableCors({ origin: [...options.config.authAllowedOrigins], credentials: true });
  app.use(AUTH_PATH_PREFIX, setNoStore);
  app.useGlobalFilters(new DomainErrorFilter());
  if (options.docsEnabled) setUpApiDocs(app);
}
