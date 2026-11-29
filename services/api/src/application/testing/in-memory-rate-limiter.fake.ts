import type { RateLimitDecision, RateLimiter } from '../auth/rate-limiter.port.js';

export const FAKE_RETRY_AFTER_SECONDS = 600;

/** A per-key counter without a time window; `limit` is checked against the count so far. */
export class InMemoryRateLimiter implements RateLimiter {
  readonly counts = new Map<string, number>();
  /** Makes `consume` reject, like an unreachable Redis. */
  isBroken = false;

  consume(key: string, limit: number): Promise<RateLimitDecision> {
    if (this.isBroken) return Promise.reject(new Error('rate limiter is down'));
    const count = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, count);
    return Promise.resolve({
      isAllowed: count <= limit,
      retryAfterSeconds: FAKE_RETRY_AFTER_SECONDS,
    });
  }
}
