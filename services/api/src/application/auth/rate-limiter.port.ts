export interface RateLimitDecision {
  readonly isAllowed: boolean;
  /** Seconds until the window of `key` ends; meaningful when `isAllowed` is false. */
  readonly retryAfterSeconds: number;
}

/** Fixed-window counter shared by all API instances. */
export interface RateLimiter {
  /** Counts one attempt for `key` and reports whether it is within `limit` per `windowSeconds`. */
  consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision>;
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');
