/**
 * Seconds for which a connection's runs are served from the cache; a webhook drops them earlier.
 */
export const CI_RUNS_TTL_SECONDS = 60;

const CONNECTION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns `ci:{connectionId}:runs` with the id lower-cased, or `null` if it is not a UUID, so keys
 * are built only from checked values.
 */
export function ciRunsKey(connectionId: string): string | null {
  return CONNECTION_ID_PATTERN.test(connectionId) ? `ci:${connectionId.toLowerCase()}:runs` : null;
}
