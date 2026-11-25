import { describe, expect, it } from 'vitest';

import { healthResponseSchema } from './health-response.js';

const healthyBody = { status: 'ok', checks: { postgres: 'up', redis: 'up' } };

describe('healthResponseSchema', () => {
  it('accepts a healthy body', () => {
    expect(healthResponseSchema.parse(healthyBody)).toEqual(healthyBody);
  });

  it('accepts an error body with a failed dependency', () => {
    const body = { status: 'error', checks: { postgres: 'up', redis: 'down' } };
    expect(healthResponseSchema.safeParse(body).success).toBe(true);
  });

  it('rejects an unknown status', () => {
    const body = { ...healthyBody, status: 'degraded' };
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('rejects an unknown dependency state', () => {
    const body = { status: 'ok', checks: { postgres: 'up', redis: 'slow' } };
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('rejects extra top-level keys', () => {
    const body = { ...healthyBody, version: '1.0.0' };
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('rejects extra keys in checks', () => {
    const body = { status: 'ok', checks: { postgres: 'up', redis: 'up', kafka: 'up' } };
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a body without a redis check', () => {
    const body = { status: 'ok', checks: { postgres: 'up' } };
    expect(healthResponseSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a body without checks', () => {
    expect(healthResponseSchema.safeParse({ status: 'ok' }).success).toBe(false);
  });
});
