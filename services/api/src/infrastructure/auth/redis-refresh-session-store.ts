import type { Redis } from 'ioredis';
import {
  REFRESH_REUSE_GRACE_MS,
  REFRESH_TOKEN_TTL_SECONDS,
} from '../../application/auth/session-lifetimes.js';
import type {
  RefreshFamilyStart,
  RefreshRotation,
  RefreshSessionStore,
} from '../../application/auth/refresh-session-store.port.js';
import { REVOKE_ALL_REFRESH_SCRIPT, ROTATE_REFRESH_SCRIPT } from './refresh-rotate.lua.js';
import {
  FAMILY_KEY_PREFIX,
  USER_KEY_PREFIX,
  familyKey,
  userFamiliesKey,
} from './refresh-session-keys.js';

/** Refresh families in Redis; only SHA-256 hashes of secrets are stored, never the secrets. */
export class RedisRefreshSessionStore implements RefreshSessionStore {
  constructor(private readonly redis: Redis) {}

  async start(family: RefreshFamilyStart): Promise<void> {
    const userKey = userFamiliesKey(family.userId);
    const results = await this.redis
      .multi()
      .del(familyKey(family.familyId))
      .hset(familyKey(family.familyId), {
        user: family.userId,
        cur: family.secretHash,
        rotatedAt: String(family.now.getTime()),
      })
      .expire(familyKey(family.familyId), REFRESH_TOKEN_TTL_SECONDS)
      .sadd(userKey, family.familyId)
      .expire(userKey, REFRESH_TOKEN_TTL_SECONDS)
      .exec();
    failOnCommandError(results);
  }

  async rotate(
    familyId: string,
    presentedHash: string,
    newHash: string,
    now: Date,
  ): Promise<RefreshRotation> {
    const reply = await this.redis.eval(
      ROTATE_REFRESH_SCRIPT,
      1,
      familyKey(familyId),
      presentedHash,
      newHash,
      String(now.getTime()),
      String(REFRESH_REUSE_GRACE_MS),
      String(REFRESH_TOKEN_TTL_SECONDS),
      USER_KEY_PREFIX,
      familyId,
    );
    return parseRotation(reply);
  }

  async revokeFamily(familyId: string): Promise<void> {
    const userId = await this.redis.hget(familyKey(familyId), 'user');
    const transaction = this.redis.multi().del(familyKey(familyId));
    if (userId !== null) transaction.srem(userFamiliesKey(userId), familyId);
    failOnCommandError(await transaction.exec());
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.redis.eval(REVOKE_ALL_REFRESH_SCRIPT, 1, userFamiliesKey(userId), FAMILY_KEY_PREFIX);
  }
}

function failOnCommandError(results: readonly (readonly [Error | null, unknown])[] | null): void {
  if (results === null) throw new Error('Redis transaction was aborted.');
  for (const [error] of results) {
    if (error !== null) throw error;
  }
}

function parseRotation(reply: unknown): RefreshRotation {
  if (Array.isArray(reply)) {
    const values: unknown[] = reply;
    const [outcome, userId] = values;
    if (outcome === 'missing' || outcome === 'reuse') return { outcome };
    if ((outcome === 'rotated' || outcome === 'grace') && typeof userId === 'string') {
      return { outcome, userId };
    }
  }
  throw new Error('Unexpected reply of the refresh rotation script.');
}
