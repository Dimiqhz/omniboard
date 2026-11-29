import { describe, expect, it } from 'vitest';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { RefreshReuseDetectedError } from '../../domain/errors/refresh-reuse-detected.error.js';
import { parseRefreshToken } from '../../domain/identity/refresh-token.js';
import { createAuthTestKit } from '../testing/auth-test-kit.fake.js';
import { FAKE_HASH_PREFIX } from '../testing/counting-password-hasher.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { LoginCommand } from './login.command.js';
import { LoginHandler } from './login.handler.js';
import { RefreshSessionCommand } from './refresh-session.command.js';
import { RefreshSessionHandler } from './refresh-session.handler.js';
import { REFRESH_REUSE_GRACE_MS, REFRESH_TOKEN_TTL_SECONDS } from './session-lifetimes.js';

const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const PASSWORD = 'correct horse battery';

async function setup() {
  const kit = createAuthTestKit();
  kit.accounts.seedUser({
    id: USER_ID,
    email: 'anna@example.com',
    displayName: 'Анна Соколова',
    passwordHash: `${FAKE_HASH_PREFIX}${PASSWORD}`,
  });
  const login = new LoginHandler(
    kit.accounts,
    kit.passwordHasher,
    kit.rateLimiter,
    { perIp: 100, perEmail: 100, windowSeconds: 900 },
    kit.journal,
    kit.clock,
    kit.sessions,
  );
  const handler = new RefreshSessionHandler(
    kit.refreshSessions,
    kit.accounts,
    kit.clock,
    kit.sessions,
  );
  const { refreshToken: first } = await login.execute(
    new LoginCommand('anna@example.com', PASSWORD, '203.0.113.7', 'test'),
  );
  return { kit, handler, first };
}

const refresh = (token: string) => new RefreshSessionCommand(token);

async function rotated(handler: RefreshSessionHandler, token: string): Promise<string> {
  const result = await handler.execute(refresh(token));
  if (result.refreshToken === null) throw new Error('expected a new refresh token');
  return result.refreshToken;
}

describe('RefreshSessionHandler', () => {
  describe('rotated', () => {
    it('returns an access token and a new token of the same family', async () => {
      const { handler, first } = await setup();

      const result = await handler.execute(refresh(first));

      expect(result.session.user.id).toBe(USER_ID);
      expect(result.session.expiresInSeconds).toBe(900);
      const before = parseRefreshToken(first);
      const after = parseRefreshToken(result.refreshToken ?? '');
      expect(after?.familyId).toBe(before?.familyId);
      expect(after?.secret).not.toBe(before?.secret);
    });

    it('lets the new token rotate again', async () => {
      const { handler, first } = await setup();
      const second = await rotated(handler, first);

      await expect(handler.execute(refresh(second))).resolves.toMatchObject({
        session: { user: { id: USER_ID } },
      });
    });
  });

  describe('grace', () => {
    it('answers the previous token within the window with an access token and no new cookie', async () => {
      const { kit, handler, first } = await setup();
      const second = await rotated(handler, first);
      kit.clock.advanceMs(REFRESH_REUSE_GRACE_MS);

      const repeated = await handler.execute(refresh(first));

      expect(repeated.refreshToken).toBeNull();
      expect(repeated.session.user.id).toBe(USER_ID);
      await expect(handler.execute(refresh(second))).resolves.toMatchObject({
        session: { user: { id: USER_ID } },
      });
    });

    it('serves two requests with one token that arrive together: one rotates, one is a grace repeat', async () => {
      const { handler, first } = await setup();

      const [a, b] = await Promise.all([
        handler.execute(refresh(first)),
        handler.execute(refresh(first)),
      ]);

      expect([a.refreshToken === null, b.refreshToken === null].sort()).toEqual([false, true]);
    });
  });

  describe('reuse', () => {
    it('rejects the previous token after the window and revokes the whole family', async () => {
      const { kit, handler, first } = await setup();
      const second = await rotated(handler, first);
      kit.clock.advanceMs(REFRESH_REUSE_GRACE_MS + 1);

      await expect(handler.execute(refresh(first))).rejects.toThrow(RefreshReuseDetectedError);

      await expect(handler.execute(refresh(second))).rejects.toThrow(InvalidSessionError);
      expect(kit.refreshSessions.families.size).toBe(0);
    });

    it('rejects a token of a known family with a secret that was never issued', async () => {
      const { kit, handler, first } = await setup();
      const forged = `${parseRefreshToken(first)?.familyId ?? ''}.${'B'.repeat(43)}`;

      await expect(handler.execute(refresh(forged))).rejects.toThrow(RefreshReuseDetectedError);

      expect(kit.refreshSessions.families.size).toBe(0);
    });

    it('revokes only that family: a second device keeps its session', async () => {
      const { kit, handler, first } = await setup();
      const otherDevice = await new LoginHandler(
        kit.accounts,
        kit.passwordHasher,
        kit.rateLimiter,
        { perIp: 100, perEmail: 100, windowSeconds: 900 },
        kit.journal,
        kit.clock,
        kit.sessions,
      ).execute(new LoginCommand('anna@example.com', PASSWORD, '203.0.113.8', 'test'));
      await rotated(handler, first);
      kit.clock.advanceMs(REFRESH_REUSE_GRACE_MS + 1);
      await handler.execute(refresh(first)).catch(() => undefined);

      await expect(handler.execute(refresh(otherDevice.refreshToken))).resolves.toBeDefined();
    });
  });

  describe('missing', () => {
    it('rejects a well-formed token of an unknown family', async () => {
      const { handler } = await setup();

      await expect(handler.execute(refresh(`${USER_ID}.${'A'.repeat(43)}`))).rejects.toThrow(
        InvalidSessionError,
      );
    });

    it('rejects a family after its lifetime', async () => {
      const { kit, handler, first } = await setup();
      kit.clock.advanceMs(REFRESH_TOKEN_TTL_SECONDS * 1000);

      await expect(handler.execute(refresh(first))).rejects.toThrow(InvalidSessionError);
    });

    it.each(['', 'garbage', `${USER_ID}.short`])(
      'rejects the malformed token %j',
      async (token) => {
        const { kit, handler } = await setup();
        const familiesBefore = kit.refreshSessions.families.size;

        await expect(handler.execute(refresh(token))).rejects.toThrow(InvalidSessionError);

        expect(kit.refreshSessions.families.size).toBe(familiesBefore);
      },
    );

    it('revokes the family and rejects when the user has been deleted', async () => {
      const { kit, handler, first } = await setup();
      kit.accounts.users.delete(USER_ID);

      await expect(handler.execute(refresh(first))).rejects.toThrow(InvalidSessionError);

      expect(kit.refreshSessions.families.size).toBe(0);
    });
  });

  it('extends the family lifetime from the moment of the rotation', async () => {
    const { kit, handler, first } = await setup();
    const halfLife = (REFRESH_TOKEN_TTL_SECONDS * 1000) / 2;
    kit.clock.advanceMs(halfLife);
    const second = await rotated(handler, first);
    kit.clock.advanceMs(halfLife + 1000);

    await expect(handler.execute(refresh(second))).resolves.toBeDefined();
    expect(kit.clock.now().getTime() - FIXED_CLOCK_START.getTime()).toBeGreaterThan(
      REFRESH_TOKEN_TTL_SECONDS * 1000,
    );
  });
});
