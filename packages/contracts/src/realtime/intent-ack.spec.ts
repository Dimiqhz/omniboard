import { describe, expect, it } from 'vitest';

import { REALTIME_ERROR_CODES, intentAckSchema } from './intent-ack.js';

describe('intentAckSchema', () => {
  it('accepts a success ack without data', () => {
    expect(intentAckSchema.parse({ ok: true })).toEqual({ ok: true });
  });

  it('accepts a success ack with data', () => {
    const ack = { ok: true, data: { version: 5 } };
    expect(intentAckSchema.parse(ack)).toEqual(ack);
  });

  it.each(REALTIME_ERROR_CODES)('accepts a failure ack with code %s', (code) => {
    const ack = { ok: false, error: { code, message: 'Нет доступа' } };
    expect(intentAckSchema.parse(ack)).toEqual(ack);
  });

  it('keeps the closed list of error codes', () => {
    expect([...REALTIME_ERROR_CODES]).toEqual([
      'unauthorized',
      'forbidden',
      'invalid_payload',
      'room_unavailable',
      'not_found',
      'conflict',
      'limit_exceeded',
      'rate_limited',
    ]);
  });

  it('rejects an unknown error code', () => {
    const ack = { ok: false, error: { code: 'internal_error', message: 'x' } };
    expect(intentAckSchema.safeParse(ack).success).toBe(false);
  });

  it('rejects a failure ack without an error', () => {
    expect(intentAckSchema.safeParse({ ok: false }).success).toBe(false);
  });

  it('rejects a failure ack with an extra field in the error', () => {
    const ack = { ok: false, error: { code: 'forbidden', message: 'x', stack: 'at ...' } };
    expect(intentAckSchema.safeParse(ack).success).toBe(false);
  });

  it('rejects an error field in a success ack', () => {
    const ack = { ok: true, error: { code: 'forbidden', message: 'x' } };
    expect(intentAckSchema.safeParse(ack).success).toBe(false);
  });

  it('rejects a non-boolean ok', () => {
    expect(intentAckSchema.safeParse({ ok: 'yes' }).success).toBe(false);
  });
});
