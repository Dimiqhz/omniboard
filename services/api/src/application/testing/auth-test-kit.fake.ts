import { CountingPasswordHasher } from './counting-password-hasher.fake.js';
import { FakeAccessTokenIssuer } from './fake-access-tokens.fake.js';
import { FixedClock } from './fixed-clock.fake.js';
import { InMemoryRateLimiter } from './in-memory-rate-limiter.fake.js';
import { InMemoryRefreshSessionStore } from './in-memory-refresh-session-store.fake.js';
import { InMemoryUserAccountRepository } from './in-memory-user-account-repository.fake.js';
import { RecordingLoginJournal } from './recording-login-journal.fake.js';
import { SequentialIdGenerator } from './sequential-id-generator.fake.js';
import { SessionIssuer } from '../auth/session-issuer.js';
import type { LoginRateLimits } from '../auth/login-rate-limits.port.js';

export const TEST_LOGIN_LIMITS: LoginRateLimits = { perIp: 3, perEmail: 2, windowSeconds: 900 };

/** A consistent set of fakes for auth handler tests. */
export interface AuthTestKit {
  readonly accounts: InMemoryUserAccountRepository;
  readonly passwordHasher: CountingPasswordHasher;
  readonly accessTokens: FakeAccessTokenIssuer;
  readonly refreshSessions: InMemoryRefreshSessionStore;
  readonly rateLimiter: InMemoryRateLimiter;
  readonly journal: RecordingLoginJournal;
  readonly ids: SequentialIdGenerator;
  readonly clock: FixedClock;
  readonly sessions: SessionIssuer;
}

export function createAuthTestKit(): AuthTestKit {
  const accessTokens = new FakeAccessTokenIssuer();
  const refreshSessions = new InMemoryRefreshSessionStore();
  const ids = new SequentialIdGenerator();
  const clock = new FixedClock();
  return {
    accounts: new InMemoryUserAccountRepository(),
    passwordHasher: new CountingPasswordHasher(),
    accessTokens,
    refreshSessions,
    rateLimiter: new InMemoryRateLimiter(),
    journal: new RecordingLoginJournal(),
    ids,
    clock,
    sessions: new SessionIssuer(accessTokens, refreshSessions, ids, clock),
  };
}
