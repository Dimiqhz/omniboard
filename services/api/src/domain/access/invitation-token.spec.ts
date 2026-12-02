import { describe, expect, it } from 'vitest';
import {
  INVITATION_TTL_DAYS,
  INVITATION_TTL_MS,
  generateInvitationToken,
  hashInvitationToken,
  invitationExpiresAt,
  isInvitationExpired,
} from './invitation-token.js';

describe('generateInvitationToken', () => {
  it('is 43 base64url characters: 32 bytes', () => {
    expect(generateInvitationToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('gives a different token every time', () => {
    const tokens = new Set(Array.from({ length: 200 }, () => generateInvitationToken()));

    expect(tokens.size).toBe(200);
  });
});

describe('hashInvitationToken', () => {
  it('is the sha256 of the token in hex and never the token', () => {
    const token = generateInvitationToken();

    const hash = hashInvitationToken(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashInvitationToken(token)).toBe(hash);
  });

  it('matches a known sha256 digest', () => {
    expect(hashInvitationToken('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});

describe('invitation lifetime', () => {
  const created = new Date('2026-11-01T09:00:00.000Z');

  it('is seven days', () => {
    expect(INVITATION_TTL_DAYS).toBe(7);
    expect(invitationExpiresAt(created).toISOString()).toBe('2026-11-08T09:00:00.000Z');
    expect(INVITATION_TTL_MS).toBe(7 * 24 * 3600 * 1000);
  });

  it('is not expired a millisecond before the deadline and is expired at it', () => {
    const expiresAt = invitationExpiresAt(created);

    expect(isInvitationExpired(expiresAt, new Date(expiresAt.getTime() - 1))).toBe(false);
    expect(isInvitationExpired(expiresAt, expiresAt)).toBe(true);
  });
});
