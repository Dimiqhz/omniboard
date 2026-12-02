import { randomBytes } from 'node:crypto';
import { sha256Hex } from '../identity/sha256.js';

export const INVITATION_TOKEN_BYTES = 32;
export const INVITATION_TTL_DAYS = 7;
const MILLISECONDS_PER_DAY = 86_400_000;
export const INVITATION_TTL_MS = INVITATION_TTL_DAYS * MILLISECONDS_PER_DAY;

/**
 * Generates 32 CSPRNG bytes as base64url (43 characters). The token is shown once and only its hash
 * is stored.
 */
export function generateInvitationToken(): string {
  return randomBytes(INVITATION_TOKEN_BYTES).toString('base64url');
}

export function hashInvitationToken(token: string): string {
  return sha256Hex(token);
}

export function invitationExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + INVITATION_TTL_MS);
}

export function isInvitationExpired(expiresAt: Date, now: Date): boolean {
  return expiresAt.getTime() <= now.getTime();
}
