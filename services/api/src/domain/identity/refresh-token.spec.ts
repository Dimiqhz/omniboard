import { describe, expect, it } from 'vitest';
import {
  REFRESH_SECRET_BYTES,
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
} from './refresh-token.js';

const FAMILY_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const SECRET = 'A'.repeat(43);

describe('generateRefreshSecret', () => {
  it('is 32 bytes of base64url: 43 characters of the url-safe alphabet', () => {
    const secret = generateRefreshSecret();

    expect(Buffer.from(secret, 'base64url')).toHaveLength(REFRESH_SECRET_BYTES);
    expect(secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('differs between calls', () => {
    expect(generateRefreshSecret()).not.toBe(generateRefreshSecret());
  });
});

describe('formatRefreshToken and parseRefreshToken', () => {
  it('round-trip', () => {
    const secret = generateRefreshSecret();

    const token = formatRefreshToken({ familyId: FAMILY_ID, secret });

    expect(token).toBe(`${FAMILY_ID}.${secret}`);
    expect(parseRefreshToken(token)).toEqual({ familyId: FAMILY_ID, secret });
  });

  it.each([
    ['empty', ''],
    ['no separator', `${FAMILY_ID}${SECRET}`],
    ['family id is not a uuid', `not-a-uuid.${SECRET}`],
    ['upper-case family id', `${FAMILY_ID.toUpperCase()}.${SECRET}`],
    ['secret too short', `${FAMILY_ID}.${'A'.repeat(42)}`],
    ['secret too long', `${FAMILY_ID}.${'A'.repeat(44)}`],
    ['secret outside the alphabet', `${FAMILY_ID}.${'A'.repeat(42)}+`],
    ['a second separator', `${FAMILY_ID}.${SECRET}.x`],
    ['leading whitespace', ` ${FAMILY_ID}.${SECRET}`],
    ['trailing newline', `${FAMILY_ID}.${SECRET}\n`],
    ['oversized input', 'a'.repeat(100_000)],
  ])('rejects a token with %s', (_label, raw) => {
    expect(parseRefreshToken(raw)).toBeNull();
  });
});

describe('hashRefreshSecret', () => {
  it('is the SHA-256 of the secret in hex', () => {
    expect(hashRefreshSecret('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
