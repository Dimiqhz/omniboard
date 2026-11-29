import { SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../../application/clock.port.js';
import { JoseAccessTokens } from './jose-access-tokens.js';

const SECRET = 'unit-test-secret-0123456789abcdef-0123';
const OTHER_SECRET = 'other-unit-test-secret-9876543210-abcd';
const ORIGIN = 'https://api.omniboard.example';
const USER_ID = '0e6b3a91-4d27-4c58-9f10-8a5c2d7e3b46';
const TTL_SECONDS = 900;
const ISSUED_AT = new Date('2026-11-27T10:00:00.000Z');

class FakeClock implements Clock {
  constructor(public current: Date) {}
  now(): Date {
    return this.current;
  }
}

function plusSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

/** Signs a token by hand, for cases the adapter itself never issues. */
function forge(options: {
  readonly secret?: string;
  readonly alg?: 'HS256' | 'HS384';
  readonly issuer?: string;
  readonly audience?: string;
  readonly subject?: string;
  readonly expiresInSeconds?: number;
}): Promise<string> {
  const issuedAtSeconds = Math.floor(ISSUED_AT.getTime() / 1000);
  const jwt = new SignJWT({})
    .setProtectedHeader({ alg: options.alg ?? 'HS256' })
    .setIssuer(options.issuer ?? ORIGIN)
    .setAudience(options.audience ?? ORIGIN)
    .setIssuedAt(issuedAtSeconds)
    .setExpirationTime(issuedAtSeconds + (options.expiresInSeconds ?? TTL_SECONDS));
  if (options.subject !== undefined) jwt.setSubject(options.subject);
  return jwt.sign(new TextEncoder().encode(options.secret ?? SECRET));
}

describe('JoseAccessTokens', () => {
  const clock = new FakeClock(ISSUED_AT);
  const tokens = new JoseAccessTokens({ secret: SECRET, origin: ORIGIN }, clock);

  async function issue(): Promise<string> {
    return tokens.issue({ userId: USER_ID, issuedAt: ISSUED_AT, ttlSeconds: TTL_SECONDS });
  }

  it('round-trips the user id and the expiry', async () => {
    const claims = await tokens.verify(await issue());

    expect(claims).toEqual({ userId: USER_ID, expiresAt: plusSeconds(ISSUED_AT, TTL_SECONDS) });
  });

  it('signs with HS256 and carries no claim beyond sub, iss, aud, iat and exp', async () => {
    const [header, payload] = (await issue()).split('.');
    const decode = (part: string | undefined): unknown =>
      JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8'));

    expect(decode(header)).toEqual({ alg: 'HS256' });
    expect(decode(payload)).toEqual({
      sub: USER_ID,
      iss: ORIGIN,
      aud: ORIGIN,
      iat: ISSUED_AT.getTime() / 1000,
      exp: ISSUED_AT.getTime() / 1000 + TTL_SECONDS,
    });
  });

  it('accepts the token up to the last second and rejects it at exp (no clock tolerance)', async () => {
    const token = await issue();

    clock.current = plusSeconds(ISSUED_AT, TTL_SECONDS - 1);
    await expect(tokens.verify(token)).resolves.not.toBeNull();
    clock.current = plusSeconds(ISSUED_AT, TTL_SECONDS);
    await expect(tokens.verify(token)).resolves.toBeNull();
    clock.current = ISSUED_AT;
  });

  it('rejects a token signed with another key', async () => {
    await expect(tokens.verify(await forge({ secret: OTHER_SECRET }))).resolves.toBeNull();
  });

  it('rejects a token of another algorithm even when the key is right', async () => {
    await expect(tokens.verify(await forge({ alg: 'HS384' }))).resolves.toBeNull();
  });

  it('rejects alg=none', async () => {
    const encode = (value: object): string =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const unsigned = `${encode({ alg: 'none' })}.${encode({ sub: USER_ID, iss: ORIGIN, aud: ORIGIN, iat: 1, exp: 4_000_000_000 })}.`;

    await expect(tokens.verify(unsigned)).resolves.toBeNull();
  });

  it('rejects a foreign issuer and a foreign audience', async () => {
    await expect(
      tokens.verify(await forge({ issuer: 'https://evil.example', subject: USER_ID })),
    ).resolves.toBeNull();
    await expect(
      tokens.verify(await forge({ audience: 'https://evil.example', subject: USER_ID })),
    ).resolves.toBeNull();
  });

  it('rejects a token without sub and one whose sub is not a UUID', async () => {
    await expect(tokens.verify(await forge({}))).resolves.toBeNull();
    await expect(tokens.verify(await forge({ subject: 'admin' }))).resolves.toBeNull();
  });

  it('rejects a token with a tampered payload', async () => {
    const [header, , signature] = (await issue()).split('.');
    const payload = Buffer.from(
      JSON.stringify({ sub: USER_ID.replace('0e6b', 'ffff'), iss: ORIGIN, aud: ORIGIN }),
    ).toString('base64url');

    await expect(
      tokens.verify(`${header ?? ''}.${payload}.${signature ?? ''}`),
    ).resolves.toBeNull();
  });

  it.each(['', 'abc', 'a.b', 'a.b.c', ' '])('rejects the malformed token %j', async (token) => {
    await expect(tokens.verify(token)).resolves.toBeNull();
  });

  it('drops an oversized token before parsing it', async () => {
    await expect(tokens.verify('a'.repeat(5000))).resolves.toBeNull();
  });
});
