/** Largest `setTimeout` delay in milliseconds (signed 32-bit); a larger one fires at once. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

export interface SessionWatchOptions {
  readonly expiresAtMs: number;
  readonly recheckIntervalMs: number;
  readonly nowMs: () => number;
  /** Called once, when the access token of the connection has expired. */
  readonly onExpired: () => void;
  /** Called every `recheckIntervalMs`; the next run starts after the previous one settles. */
  readonly onRecheck: () => Promise<void>;
}

/**
 * Starts a connection's token expiry timer and periodic room recheck; both are unreferenced.
 * Returns a stop function to call when the connection goes away.
 */
export function startSessionWatch(options: SessionWatchOptions): () => void {
  let expiryTimer: NodeJS.Timeout | undefined;
  let isRechecking = false;

  const scheduleExpiry = (): void => {
    const remainingMs = options.expiresAtMs - options.nowMs();
    if (remainingMs <= 0) {
      options.onExpired();
      return;
    }
    expiryTimer = setTimeout(scheduleExpiry, Math.min(remainingMs, MAX_TIMER_DELAY_MS));
    expiryTimer.unref();
  };

  const recheckTimer = setInterval(() => {
    if (isRechecking) return;
    isRechecking = true;
    options
      .onRecheck()
      .catch(() => {})
      .finally(() => {
        isRechecking = false;
      });
  }, options.recheckIntervalMs);
  recheckTimer.unref();
  scheduleExpiry();

  return () => {
    clearTimeout(expiryTimer);
    clearInterval(recheckTimer);
  };
}
