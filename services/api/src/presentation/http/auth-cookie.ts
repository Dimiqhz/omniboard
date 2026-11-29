import { REFRESH_TOKEN_TTL_SECONDS } from '../../application/auth/session-lifetimes.js';

export const REFRESH_COOKIE_NAME = 'ob_refresh';
/** Cookie path that limits the refresh cookie to the auth endpoints. */
export const REFRESH_COOKIE_PATH = '/auth';

const COOKIE_ATTRIBUTES = `Path=${REFRESH_COOKIE_PATH}; HttpOnly; Secure; SameSite=Strict`;
const COOKIE_VALUE_PATTERN = /^[A-Za-z0-9._-]+$/;

/** The `Set-Cookie` value that stores a refresh token for 30 days. */
export function serializeRefreshCookie(token: string): string {
  if (!COOKIE_VALUE_PATTERN.test(token)) {
    throw new TypeError('Refresh token contains characters that are not allowed in a cookie.');
  }
  return `${REFRESH_COOKIE_NAME}=${token}; Max-Age=${String(REFRESH_TOKEN_TTL_SECONDS)}; ${COOKIE_ATTRIBUTES}`;
}

/** The `Set-Cookie` value that makes the browser drop the refresh cookie. */
export function serializeClearedRefreshCookie(): string {
  return `${REFRESH_COOKIE_NAME}=; Max-Age=0; ${COOKIE_ATTRIBUTES}`;
}

/** Reads the refresh token from a `Cookie` header; the first cookie of that name wins. */
export function readRefreshCookie(header: string | undefined): string | undefined {
  if (header === undefined) return undefined;
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=');
    if (separator === -1) continue;
    if (pair.slice(0, separator).trim() !== REFRESH_COOKIE_NAME) continue;
    const value = pair.slice(separator + 1).trim();
    return value === '' ? undefined : value;
  }
  return undefined;
}
