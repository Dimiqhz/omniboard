const MAX_REDIRECT_LENGTH = 2048;

/**
 * Validates the post-sign-in redirect by comparing the origin of the parsed URL, not the raw
 * string, with `allowedOrigins`. Returns the normalized URL, or `null` for anything else.
 */
export function parseRedirectTarget(
  raw: unknown,
  allowedOrigins: readonly string[],
): string | null {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_REDIRECT_LENGTH) return null;
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  const isWebUrl = url.protocol === 'http:' || url.protocol === 'https:';
  const hasUserInfo = url.username !== '' || url.password !== '';
  if (!isWebUrl || hasUserInfo) return null;
  return allowedOrigins.includes(url.origin) ? url.href : null;
}
