import { randomBytes } from 'node:crypto';
import { sha256Hex } from './sha256.js';

export const REFRESH_SECRET_BYTES = 32;
const REFRESH_TOKEN_MAX_LENGTH = 128;
const TOKEN_PATTERN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/;

export interface RefreshTokenParts {
  readonly familyId: string;
  readonly secret: string;
}

/** Returns 32 bytes from a CSPRNG as base64url (43 characters). */
export function generateRefreshSecret(): string {
  return randomBytes(REFRESH_SECRET_BYTES).toString('base64url');
}

/** The opaque cookie value: `<familyId>.<secret>`. */
export function formatRefreshToken(parts: RefreshTokenParts): string {
  return `${parts.familyId}.${parts.secret}`;
}

/** Splits a presented token; returns `null` for anything not exactly in the issued shape. */
export function parseRefreshToken(raw: string): RefreshTokenParts | null {
  if (raw.length > REFRESH_TOKEN_MAX_LENGTH) return null;
  const match = TOKEN_PATTERN.exec(raw);
  const familyId = match?.[1];
  const secret = match?.[2];
  return familyId === undefined || secret === undefined ? null : { familyId, secret };
}

/** Only this hash of the secret is ever stored; the secret itself lives in the cookie. */
export function hashRefreshSecret(secret: string): string {
  return sha256Hex(secret);
}
