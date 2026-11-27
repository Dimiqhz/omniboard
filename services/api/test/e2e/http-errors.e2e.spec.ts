import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { apiErrorBodySchema } from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JSON_BODY_LIMIT_BYTES } from '../../src/presentation/http/configure-http-app.js';
import { createHttpTestApp } from './support/create-http-test-app.js';
import { SECRET_FAILURE_TEXT } from './support/http-probe.controller.js';

const VALID_UUID = '0b4d3a52-4f2e-4c52-9b57-6a0a3b1f6a11';

function paddedBody(totalBytes: number): string {
  const prefix = '{"name":"';
  const suffix = '"}';
  return prefix + 'a'.repeat(totalBytes - prefix.length - suffix.length) + suffix;
}

describe('HTTP error format (e2e)', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    app = await createHttpTestApp();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 400 VALIDATION_FAILED with the field path for a malformed uuid, without echoing it', async () => {
    const response = await request(server).get('/probe/items/not-a-uuid-<script>');

    expect(response.status).toBe(400);
    const { error } = apiErrorBodySchema.parse(response.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(response.text).not.toContain('script');
  });

  it('passes a valid uuid through the pipe', async () => {
    const response = await request(server).get(`/probe/items/${VALID_UUID}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: VALID_UUID });
  });

  it('answers 400 naming the invalid body field', async () => {
    const response = await request(server).post('/probe/boards').send({ name: '   ' });

    expect(response.status).toBe(400);
    const { error } = apiErrorBodySchema.parse(response.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.message).toContain('name');
  });

  it('answers 400 with a fixed text for malformed JSON', async () => {
    const response = await request(server)
      .post('/probe/boards')
      .set('Content-Type', 'application/json')
      .send('{"name": "x", secret-token-123');

    expect(response.status).toBe(400);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VALIDATION_FAILED');
    expect(response.text).not.toContain('secret-token');
  });

  it('answers 404 NOT_FOUND in the common body format for an unknown route', async () => {
    const response = await request(server).get('/no/such/route');

    expect(response.status).toBe(404);
    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
    expect(response.text).not.toContain('/no/such/route');
  });

  it('answers 404 NOT_FOUND for a NotFoundError from a handler without its message', async () => {
    const response = await request(server).get('/probe/missing');

    expect(response.status).toBe(404);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
    expect(response.text).not.toContain('board 42');
  });

  it('answers 409 VERSION_CONFLICT for a VersionConflictError from a handler', async () => {
    const response = await request(server).get('/probe/conflict');

    expect(response.status).toBe(409);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VERSION_CONFLICT');
  });

  it('answers 413 PAYLOAD_TOO_LARGE for a body over the limit', async () => {
    const response = await request(server)
      .post('/probe/boards')
      .set('Content-Type', 'application/json')
      .send(paddedBody(JSON_BODY_LIMIT_BYTES + 1));

    expect(response.status).toBe(413);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('accepts a body just under the limit and rejects it only by schema (name too long)', async () => {
    const response = await request(server)
      .post('/probe/boards')
      .set('Content-Type', 'application/json')
      .send(paddedBody(JSON_BODY_LIMIT_BYTES - 1));

    expect(response.status).toBe(400);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VALIDATION_FAILED');
  });

  it('answers 500 INTERNAL for an unknown error without its message or stack', async () => {
    const response = await request(server).get('/probe/boom');

    expect(response.status).toBe(500);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('INTERNAL');
    expect(response.text).not.toContain(SECRET_FAILURE_TEXT);
    expect(response.text).not.toContain('hunter2');
    expect(response.text).not.toContain('.ts');
    expect(response.headers['x-correlation-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});
