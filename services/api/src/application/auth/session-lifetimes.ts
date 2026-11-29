/** Access JWT lifetime in seconds: `exp` = `iat` + this value. */
export const ACCESS_TOKEN_TTL_SECONDS = 900;

/** Refresh family lifetime and the `Max-Age` of its cookie, in seconds (30 days). */
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * Milliseconds after a rotation during which the previous refresh token is still honoured. A
 * request presenting it, such as a second tab loading at once, gets an access token but no new
 * cookie.
 */
export const REFRESH_REUSE_GRACE_MS = 10_000;
