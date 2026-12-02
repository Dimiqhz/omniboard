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
      'LAST_OWNER_REQUIRED',
      'ROLE_NAME_TAKEN',
      'PROJECT_KEY_TAKEN',
      'ROLE_IN_USE',
      'PERMISSION_DEPENDENCY',
      'ALREADY_MEMBER',
      'INVITATION_INVALID',
      'PLAN_LIMIT_EXCEEDED',
      'PLAN_DOWNGRADE_BLOCKED',
      'ANALYTICS_RANGE_TOO_LARGE',
      'CI_PROVIDER_UNAVAILABLE',
      'CI_REPOSITORY_NOT_ALLOWED',
      'WEBHOOK_SIGNATURE_INVALID',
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

  it('accepts the details of a plan limit', () => {
    const body = {
      error: {
        code: 'PLAN_LIMIT_EXCEEDED',
        message: 'Тариф Free: не больше 3 досок.',
        details: { resource: 'boards', limit: 3, plan: 'free' },
      },
    };
    expect(apiErrorBodySchema.parse(body)).toEqual(body);
  });

  it('accepts the details of a blocked downgrade', () => {
    const body = {
      error: {
        code: 'PLAN_DOWNGRADE_BLOCKED',
        message: 'Уберите 2 доски.',
        details: { plan: 'free', violations: [{ resource: 'boards', limit: 3, used: 5 }] },
      },
    };
    expect(apiErrorBodySchema.parse(body)).toEqual(body);
  });

  it('rejects details of an unknown shape or an unknown resource', () => {
    const base = { code: 'PLAN_LIMIT_EXCEEDED', message: 'x' };
    const unknownKey = {
      error: { ...base, details: { resource: 'boards', limit: 3, plan: 'free', x: 1 } },
    };
    const unknownResource = {
      error: { ...base, details: { resource: 'cards', limit: 3, plan: 'free' } },
    };
    expect(apiErrorBodySchema.safeParse(unknownKey).success).toBe(false);
    expect(apiErrorBodySchema.safeParse(unknownResource).success).toBe(false);
  });
});
