const MAX_WEB_URL_LENGTH = 2048;

/**
 * Returns a provider link only if it is `https` on the provider's own host without credentials,
 * otherwise `null`, so a compromised response cannot inject an address into the admin page.
 */
export function providerWebUrl(value: string | null | undefined, host: string): string | null {
  if (value === null || value === undefined || value.length > MAX_WEB_URL_LENGTH) return null;
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  const isOnProviderHost =
    url.protocol === 'https:' && url.host === host && url.username === '' && url.password === '';
  return isOnProviderHost ? url.href : null;
}

/** Converts a provider timestamp to ISO-8601 UTC; `null` if absent or invalid. */
export function providerTimestamp(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

const MILLISECONDS_PER_SECOND = 1000;

/**
 * Returns whole seconds from `start` to `end`, or `null` if either is missing or `end` precedes
 * `start`.
 */
export function secondsBetween(start: string | null, end: string | null): number | null {
  if (start === null || end === null) return null;
  const milliseconds = Date.parse(end) - Date.parse(start);
  return milliseconds < 0 ? null : Math.round(milliseconds / MILLISECONDS_PER_SECOND);
}
