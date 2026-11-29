import type { Redis } from 'ioredis';
import type { RateLimitDecision, RateLimiter } from '../../application/auth/rate-limiter.port.js';

const KEY_PREFIX = 'ratelimit:';
const MILLISECONDS_PER_SECOND = 1000;

/**
 * Fixed-window counter: the first hit sets the expiry, and a key that lost its expiry (PTTL < 0)
 * gets a new one so it cannot stay blocked forever. Replies `{ count, remaining window in ms }`.
 */
const CONSUME_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { count, ttl }
`;

export class RedisRateLimiter implements RateLimiter {
  constructor(private readonly redis: Redis) {}

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision> {
    const reply = await this.redis.eval(
      CONSUME_SCRIPT,
      1,
      `${KEY_PREFIX}${key}`,
      String(windowSeconds * MILLISECONDS_PER_SECOND),
    );
    if (!Array.isArray(reply)) throw new Error('Unexpected reply of the rate limit script.');
    const values: unknown[] = reply;
    const [count, ttlMs] = values;
    if (typeof count !== 'number' || typeof ttlMs !== 'number') {
      throw new Error('Unexpected reply of the rate limit script.');
    }
    return {
      isAllowed: count <= limit,
      retryAfterSeconds: Math.max(1, Math.ceil(ttlMs / MILLISECONDS_PER_SECOND)),
    };
  }
}
