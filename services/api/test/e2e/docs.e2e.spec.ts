import type { Server } from 'node:http';
import { apiErrorBodySchema, BOARD_NAME_MAX_LENGTH } from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { isApiDocsEnabled } from '../../src/infrastructure/config/api-docs.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';

const PRODUCTION = { NODE_ENV: 'production' };

const createBoardBodySchema = z.looseObject({
  properties: z.looseObject({ name: z.looseObject({ maxLength: z.number() }) }),
  required: z.array(z.string()),
  additionalProperties: z.boolean(),
});

const operationSchema = z.looseObject({
  requestBody: z
    .looseObject({
      content: z.looseObject({ 'application/json': z.looseObject({ schema: z.unknown() }) }),
    })
    .optional(),
});

const openApiDocumentSchema = z.looseObject({
  openapi: z.string(),
  paths: z.record(z.string(), z.record(z.string(), operationSchema)),
});

async function fetchDocument(server: Server): Promise<z.infer<typeof openApiDocumentSchema>> {
  const response = await request(server).get('/docs-json');
  return openApiDocumentSchema.parse(response.body);
}

const DOCUMENTED_OPERATIONS = [
  ['post', '/projects/{projectId}/boards'],
  ['get', '/boards/{boardId}'],
  ['patch', '/boards/{boardId}'],
  ['delete', '/boards/{boardId}'],
  ['post', '/boards/{boardId}/columns'],
  ['patch', '/boards/{boardId}/columns/{columnId}'],
  ['delete', '/boards/{boardId}/columns/{columnId}'],
  ['post', '/boards/{boardId}/cards'],
  ['get', '/boards/{boardId}/cards/{cardId}'],
  ['patch', '/boards/{boardId}/cards/{cardId}'],
  ['delete', '/boards/{boardId}/cards/{cardId}'],
  ['post', '/boards/{boardId}/cards/{cardId}/move'],
  ['get', '/boards/{boardId}/cards/{cardId}/events'],
  ['get', '/health'],
] as const;

describe('isApiDocsEnabled', () => {
  it.each(['development', 'test'])('enables the docs in %s without API_DOCS', (nodeEnv) => {
    expect(isApiDocsEnabled({ NODE_ENV: nodeEnv })).toBe(true);
  });

  it('disables the docs in production without API_DOCS', () => {
    expect(isApiDocsEnabled(PRODUCTION)).toBe(false);
  });

  it('enables the docs in production with API_DOCS=true', () => {
    expect(isApiDocsEnabled({ ...PRODUCTION, API_DOCS: 'true' })).toBe(true);
  });

  it('keeps the docs disabled in production with API_DOCS=false', () => {
    expect(isApiDocsEnabled({ ...PRODUCTION, API_DOCS: 'false' })).toBe(false);
  });

  it('rejects an unknown API_DOCS value naming the key only', () => {
    expect(() => isApiDocsEnabled({ ...PRODUCTION, API_DOCS: 'secret-yes' })).toThrow(/API_DOCS$/);
  });
});

describe('API documentation (e2e)', () => {
  let enabled: ApiTestApp;
  let enabledServer: Server;
  let production: ApiTestApp;
  let productionServer: Server;
  let productionOptIn: ApiTestApp;
  let productionOptInServer: Server;

  beforeAll(async () => {
    enabled = await createApiTestApp({ docsEnabled: isApiDocsEnabled({ NODE_ENV: 'test' }) });
    enabledServer = enabled.server;
    production = await createApiTestApp({ docsEnabled: isApiDocsEnabled(PRODUCTION) });
    productionServer = production.server;
    productionOptIn = await createApiTestApp({
      docsEnabled: isApiDocsEnabled({ ...PRODUCTION, API_DOCS: 'true' }),
    });
    productionOptInServer = productionOptIn.server;
  });

  afterAll(async () => {
    await Promise.all([enabled.app.close(), production.app.close(), productionOptIn.app.close()]);
  });

  it('serves Swagger UI at /docs as text/html with the helmet headers', async () => {
    const response = await request(enabledServer).get('/docs');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/html/);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['content-security-policy']).toContain("default-src 'self'");
  });

  it('serves the Swagger UI script under the same content security policy', async () => {
    const page = await request(enabledServer).get('/docs');
    const scriptPath = /<script[^>]+src="\.?\/?([^"]+)"/.exec(page.text)?.[1];

    expect(scriptPath).toBeDefined();
    const script = await request(enabledServer).get(`/${scriptPath ?? ''}`);
    expect(script.status).toBe(200);
  });

  it('serves a JSON OpenAPI document at /docs-json', async () => {
    const response = await request(enabledServer).get('/docs-json');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(openApiDocumentSchema.parse(response.body).openapi).toMatch(/^3\./);
  });

  it.each(DOCUMENTED_OPERATIONS)('documents %s %s', async (method, path) => {
    const document = await fetchDocument(enabledServer);

    expect(Object.keys(document.paths[path] ?? {})).toContain(method);
  });

  it('describes the create board body from the contracts schema', async () => {
    const document = await fetchDocument(enabledServer);

    const operation = document.paths['/projects/{projectId}/boards']?.['post'];
    const body = createBoardBodySchema.parse(
      operation?.requestBody?.content['application/json']?.schema,
    );
    expect(body.properties.name.maxLength).toBe(BOARD_NAME_MAX_LENGTH);
    expect(body.required).toEqual(['name']);
    expect(body.additionalProperties).toBe(false);
  });

  it('does not serve the YAML document', async () => {
    const response = await request(enabledServer).get('/docs-yaml');

    expect(response.status).toBe(404);
  });

  it.each(['/docs', '/docs-json'])(
    'answers 404 NOT_FOUND on %s in production without API_DOCS',
    async (path) => {
      const response = await request(productionServer).get(path);

      expect(response.status).toBe(404);
      expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
    },
  );

  it.each(['/docs', '/docs-json'])(
    'answers 200 on %s in production with API_DOCS=true',
    async (path) => {
      const response = await request(productionOptInServer).get(path);

      expect(response.status).toBe(200);
    },
  );
});
