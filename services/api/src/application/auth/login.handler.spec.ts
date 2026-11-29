import { describe, expect, it } from 'vitest';
import { InvalidCredentialsError } from '../../domain/errors/invalid-credentials.error.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { sha256Hex } from '../../domain/identity/sha256.js';
import { FAKE_HASH_PREFIX } from '../testing/counting-password-hasher.fake.js';
import { createAuthTestKit, TEST_LOGIN_LIMITS } from '../testing/auth-test-kit.fake.js';
import { FAKE_RETRY_AFTER_SECONDS } from '../testing/in-memory-rate-limiter.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { DUMMY_PASSWORD_HASH } from './dummy-password-hash.js';
import { LoginCommand } from './login.command.js';
import { LoginHandler } from './login.handler.js';
import { LOGIN_USER_AGENT_MAX_LENGTH } from './login-journal.port.js';
import { ACCESS_TOKEN_TTL_SECONDS } from './session-lifetimes.js';
import { parseRefreshToken } from '../../domain/identity/refresh-token.js';

const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const PASSWORD = 'correct horse battery';
const IP = '203.0.113.7';

function setup() {
  const kit = createAuthTestKit();
  kit.accounts.seedUser({
    id: USER_ID,
    email: 'anna@example.com',
    displayName: 'Анна Соколова',
    passwordHash: `${FAKE_HASH_PREFIX}${PASSWORD}`,
  });
  const handler = new LoginHandler(
    kit.accounts,
    kit.passwordHasher,
    kit.rateLimiter,
    TEST_LOGIN_LIMITS,
    kit.journal,
    kit.clock,
    kit.sessions,
  );
  return { kit, handler };
}

const login = (email: string, password: string, ip = IP, userAgent = 'Firefox/130') =>
  new LoginCommand(email, password, ip, userAgent);

describe('LoginHandler', () => {
  it('opens a session for the right password and journals a success', async () => {
    const { kit, handler } = setup();

    const opened = await handler.execute(login('Anna@Example.com ', PASSWORD));

    expect(opened.session).toEqual({
      accessToken: `access:${USER_ID}:${String(FIXED_CLOCK_START.getTime() / 1000)}`,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      user: { id: USER_ID, email: 'anna@example.com', displayName: 'Анна Соколова' },
    });
    const parts = parseRefreshToken(opened.refreshToken);
    expect(parts).not.toBeNull();
    expect(kit.refreshSessions.families.get(parts?.familyId ?? '')?.userId).toBe(USER_ID);
    expect(kit.journal.entries).toEqual([
      {
        userId: USER_ID,
        outcome: 'success',
        ip: IP,
        userAgent: 'Firefox/130',
        occurredAt: FIXED_CLOCK_START,
      },
    ]);
  });

  it('asks for the access token with exp = iat + 900 seconds', async () => {
    const { kit, handler } = setup();

    await handler.execute(login('anna@example.com', PASSWORD));

    expect(kit.accessTokens.issued).toEqual([
      { userId: USER_ID, issuedAt: FIXED_CLOCK_START, ttlSeconds: 900 },
    ]);
  });

  describe('failure is one error whatever the cause, with exactly one verification', () => {
    it.each([
      ['wrong password', 'anna@example.com', 'wrong password!!'],
      ['unknown email', 'nobody@example.com', PASSWORD],
    ])('%s', async (_label, email, password) => {
      const { kit, handler } = setup();

      const failure = await handler
        .execute(login(email, password))
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(InvalidCredentialsError);
      expect((failure as InvalidCredentialsError).message).toBe('Email or password is wrong.');
      expect(kit.passwordHasher.verifyCalls).toBe(1);
      expect(kit.refreshSessions.families.size).toBe(0);
    });

    it('verifies against the dummy hash when the email is unknown', async () => {
      const { kit, handler } = setup();

      await expect(handler.execute(login('nobody@example.com', PASSWORD))).rejects.toThrow(
        InvalidCredentialsError,
      );

      expect(kit.passwordHasher.verifiedHashes).toEqual([DUMMY_PASSWORD_HASH]);
    });

    it('verifies against the dummy hash for a user without a password', async () => {
      const { kit, handler } = setup();
      kit.accounts.seedUser({
        id: '11111111-1111-4111-8111-111111111111',
        email: 'seed@example.com',
        displayName: 'Из сидов',
        passwordHash: null,
      });

      await expect(handler.execute(login('seed@example.com', PASSWORD))).rejects.toThrow(
        InvalidCredentialsError,
      );

      expect(kit.passwordHasher.verifiedHashes).toEqual([DUMMY_PASSWORD_HASH]);
      expect(kit.journal.entries[0]?.userId).toBe('11111111-1111-4111-8111-111111111111');
    });

    it('does not accept the dummy hash as a match even if the hasher approves it', async () => {
      const { kit, handler } = setup();
      kit.passwordHasher.verify = () => Promise.resolve(true);

      await expect(handler.execute(login('nobody@example.com', PASSWORD))).rejects.toThrow(
        InvalidCredentialsError,
      );
    });
  });

  describe('journal', () => {
    it('records an unknown email with a null user and an existing one with its id', async () => {
      const { kit, handler } = setup();

      await handler.execute(login('nobody@example.com', PASSWORD)).catch(() => undefined);
      await handler.execute(login('anna@example.com', 'wrong password!!')).catch(() => undefined);

      expect(kit.journal.entries.map(({ userId, outcome }) => ({ userId, outcome }))).toEqual([
        { userId: null, outcome: 'invalid_credentials' },
        { userId: USER_ID, outcome: 'invalid_credentials' },
      ]);
    });

    it('never holds the email or the password of an attempt', async () => {
      const { kit, handler } = setup();

      await handler.execute(login('anna@example.com', 'wrong password!!')).catch(() => undefined);
      await handler.execute(login('anna@example.com', PASSWORD));

      const serialized = JSON.stringify(kit.journal.entries);
      expect(serialized).not.toContain('anna@example.com');
      expect(serialized).not.toContain('wrong password');
      expect(serialized).not.toContain(PASSWORD);
    });

    it('cuts the user agent to 256 characters and keeps 256 as it is', async () => {
      const { kit, handler } = setup();

      await handler.execute(login('anna@example.com', PASSWORD, IP, 'u'.repeat(256)));
      await handler.execute(login('anna@example.com', PASSWORD, IP, 'u'.repeat(300)));

      expect(kit.journal.entries.map((entry) => entry.userAgent.length)).toEqual([
        LOGIN_USER_AGENT_MAX_LENGTH,
        LOGIN_USER_AGENT_MAX_LENGTH,
      ]);
    });
  });

  describe('rate limits', () => {
    it('counts under a key by IP and under a key by the SHA-256 of the email', async () => {
      const { kit, handler } = setup();

      await handler.execute(login(' Anna@Example.com', PASSWORD));

      expect([...kit.rateLimiter.counts.keys()]).toEqual([
        `login:ip:${IP}`,
        `login:email:${sha256Hex('anna@example.com')}`,
      ]);
    });

    it('never puts the email into a limiter key', async () => {
      const { kit, handler } = setup();

      await handler.execute(login('anna@example.com', PASSWORD));

      expect([...kit.rateLimiter.counts.keys()].join('\n')).not.toContain('anna');
    });

    it('rejects over the per-IP limit without verifying, and journals rate_limited', async () => {
      const { kit, handler } = setup();
      for (let attempt = 0; attempt < TEST_LOGIN_LIMITS.perIp; attempt += 1) {
        await handler.execute(login(`user${String(attempt)}@example.com`, PASSWORD)).catch(() => 0);
      }
      const verifiedBefore = kit.passwordHasher.verifyCalls;

      const failure = await handler
        .execute(login('anna@example.com', PASSWORD))
        .catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(RateLimitedError);
      expect((failure as RateLimitedError).retryAfterSeconds).toBe(FAKE_RETRY_AFTER_SECONDS);
      expect(kit.passwordHasher.verifyCalls).toBe(verifiedBefore);
      expect(kit.journal.entries.at(-1)).toMatchObject({
        userId: null,
        outcome: 'rate_limited',
        ip: IP,
      });
      expect(kit.refreshSessions.families.size).toBe(0);
    });

    it('rejects over the per-email limit from other IPs, even with the right password', async () => {
      const { kit, handler } = setup();
      for (let attempt = 0; attempt < TEST_LOGIN_LIMITS.perEmail; attempt += 1) {
        await handler
          .execute(login('anna@example.com', 'wrong password!!', `198.51.100.${String(attempt)}`))
          .catch(() => 0);
      }
      const verifiedBefore = kit.passwordHasher.verifyCalls;

      await expect(
        handler.execute(login('anna@example.com', PASSWORD, '198.51.100.99')),
      ).rejects.toThrow(RateLimitedError);

      expect(kit.passwordHasher.verifyCalls).toBe(verifiedBefore);
      expect(kit.journal.entries.at(-1)?.outcome).toBe('rate_limited');
    });

    it('lets the attempt at exactly the limit through', async () => {
      const { handler } = setup();
      for (let attempt = 1; attempt < TEST_LOGIN_LIMITS.perEmail; attempt += 1) {
        await handler.execute(login('anna@example.com', 'wrong password!!')).catch(() => 0);
      }

      await expect(handler.execute(login('anna@example.com', PASSWORD))).resolves.toBeDefined();
    });

    it('does not spend the email budget of an attempt that the IP limit stopped', async () => {
      const { kit, handler } = setup();
      for (let attempt = 0; attempt < TEST_LOGIN_LIMITS.perIp; attempt += 1) {
        await handler.execute(login(`user${String(attempt)}@example.com`, PASSWORD)).catch(() => 0);
      }

      await handler.execute(login('anna@example.com', PASSWORD)).catch(() => 0);

      expect(kit.rateLimiter.counts.get(`login:email:${sha256Hex('anna@example.com')}`)).toBe(
        undefined,
      );
    });

    it('fails closed: a broken limiter rejects the login and verifies nothing', async () => {
      const { kit, handler } = setup();
      kit.rateLimiter.isBroken = true;

      await expect(handler.execute(login('anna@example.com', PASSWORD))).rejects.toThrow(
        'rate limiter is down',
      );

      expect(kit.passwordHasher.verifyCalls).toBe(0);
      expect(kit.refreshSessions.families.size).toBe(0);
    });
  });
});
