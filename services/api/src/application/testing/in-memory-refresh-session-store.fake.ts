import { REFRESH_REUSE_GRACE_MS, REFRESH_TOKEN_TTL_SECONDS } from '../auth/session-lifetimes.js';
import type {
  RefreshFamilyStart,
  RefreshRotation,
  RefreshSessionStore,
} from '../auth/refresh-session-store.port.js';

interface Family {
  userId: string;
  currentHash: string;
  previousHash: string | null;
  rotatedAt: Date | null;
  expiresAt: Date;
}

const MILLISECONDS_PER_SECOND = 1000;

/** Mirrors the state machine of the Redis script: a current and a previous hash per family. */
export class InMemoryRefreshSessionStore implements RefreshSessionStore {
  readonly families = new Map<string, Family>();

  start(family: RefreshFamilyStart): Promise<void> {
    this.families.set(family.familyId, {
      userId: family.userId,
      currentHash: family.secretHash,
      previousHash: null,
      rotatedAt: null,
      expiresAt: expiryFrom(family.now),
    });
    return Promise.resolve();
  }

  rotate(
    familyId: string,
    presentedHash: string,
    newHash: string,
    now: Date,
  ): Promise<RefreshRotation> {
    return Promise.resolve(this.rotateNow(familyId, presentedHash, newHash, now));
  }

  revokeFamily(familyId: string): Promise<void> {
    this.families.delete(familyId);
    return Promise.resolve();
  }

  revokeAllForUser(userId: string): Promise<void> {
    for (const [familyId, family] of this.families) {
      if (family.userId === userId) this.families.delete(familyId);
    }
    return Promise.resolve();
  }

  private rotateNow(
    familyId: string,
    presentedHash: string,
    newHash: string,
    now: Date,
  ): RefreshRotation {
    const family = this.families.get(familyId);
    if (family === undefined || family.expiresAt <= now) {
      this.families.delete(familyId);
      return { outcome: 'missing' };
    }
    if (presentedHash === family.currentHash) {
      family.previousHash = family.currentHash;
      family.currentHash = newHash;
      family.rotatedAt = now;
      family.expiresAt = expiryFrom(now);
      return { outcome: 'rotated', userId: family.userId };
    }
    const isPrevious = family.previousHash !== null && presentedHash === family.previousHash;
    const isWithinGrace =
      family.rotatedAt !== null &&
      now.getTime() - family.rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
    if (isPrevious && isWithinGrace) {
      return { outcome: 'grace', userId: family.userId };
    }
    this.families.delete(familyId);
    return { outcome: 'reuse' };
  }
}

function expiryFrom(now: Date): Date {
  return new Date(now.getTime() + REFRESH_TOKEN_TTL_SECONDS * MILLISECONDS_PER_SECOND);
}
