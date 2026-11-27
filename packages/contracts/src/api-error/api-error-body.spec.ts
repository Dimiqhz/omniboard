import { describe, expect, it } from 'vitest';

import { API_ERROR_CODES, apiErrorBodySchema } from './api-error-body.js';

describe('apiErrorBodySchema', () => {
  it('lists the agreed error codes', () => {
    expect([...API_ERROR_CODES]).toEqual([
      'NOT_FOUND',
      'VALIDATION_FAILED',
      'WIP_LIMIT_EXCEEDED',
      'VERSION_CONFLICT',
      'COLUMN_NOT_EMPTY',
      'INVALID_POSITION',
      'LIMIT_EXCEEDED',
      'PAYLOAD_TOO_LARGE',
      'INTERNAL',
    ]);
  });

  it.each(API_ERROR_CODES)('accepts the code %s', (code) => {
    const body = { error: { code, message: 'Сообщение' } };
    expect(apiErrorBodySchema.parse(body)).toEqual(body);
  });

  it('rejects an unknown code', () => {
    const body = { error: { code: 'TEAPOT', message: 'x' } };
    expect(apiErrorBodySchema.safeParse(body).success).toBe(false);
  });

  it('rejects a body without the error wrapper', () => {
    expect(apiErrorBodySchema.safeParse({ code: 'INTERNAL', message: 'x' }).success).toBe(false);
  });

  it('rejects a body without a message', () => {
    expect(apiErrorBodySchema.safeParse({ error: { code: 'INTERNAL' } }).success).toBe(false);
  });

  it('rejects extra keys, so stack traces cannot ride along', () => {
    const body = { error: { code: 'INTERNAL', message: 'x', stack: 'at ...' } };
    expect(apiErrorBodySchema.safeParse(body).success).toBe(false);
    expect(
      apiErrorBodySchema.safeParse({ ...body, error: { code: 'INTERNAL', message: 'x' }, trace: 1 })
        .success,
    ).toBe(false);
  });
});
