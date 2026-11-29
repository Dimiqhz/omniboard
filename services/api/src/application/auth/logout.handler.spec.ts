import { describe, expect, it } from 'vitest';
import { createAuthTestKit } from '../testing/auth-test-kit.fake.js';
import { LogoutAllCommand } from './logout-all.command.js';
import { LogoutAllHandler } from './logout-all.handler.js';
import { LogoutCommand } from './logout.command.js';
import { LogoutHandler } from './logout.handler.js';
import { RefreshSessionCommand } from './refresh-session.command.js';
import { RefreshSessionHandler } from './refresh-session.handler.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';

const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const OTHER_USER_ID = '11111111-1111-4111-8111-111111111111';

async function setup() {
  const kit = createAuthTestKit();
  const user = { id: USER_ID, email: 'anna@example.com', displayName: 'Анна Соколова' };
  kit.accounts.seedUser({ ...user, passwordHash: null });
  kit.accounts.seedUser({
    id: OTHER_USER_ID,
    email: 'boris@example.com',
    displayName: 'Борис Лебедев',
    passwordHash: null,
  });
  const phone = await kit.sessions.open(user);
  const laptop = await kit.sessions.open(user);
  const stranger = await kit.sessions.open({
    id: OTHER_USER_ID,
    email: 'boris@example.com',
    displayName: 'Борис Лебедев',
  });
  const refresh = new RefreshSessionHandler(
    kit.refreshSessions,
    kit.accounts,
    kit.clock,
    kit.sessions,
  );
  const canRefresh = (token: string) =>
    refresh.execute(new RefreshSessionCommand(token)).then(
      () => true,
      (error: unknown) => {
        if (error instanceof InvalidSessionError) return false;
        throw error;
      },
    );
  return { kit, phone, laptop, stranger, canRefresh };
}

describe('LogoutHandler', () => {
  it('revokes the family of the presented token and only that family', async () => {
    const { kit, phone, laptop, canRefresh } = await setup();

    await new LogoutHandler(kit.refreshSessions).execute(new LogoutCommand(phone.refreshToken));

    expect(await canRefresh(phone.refreshToken)).toBe(false);
    expect(await canRefresh(laptop.refreshToken)).toBe(true);
  });

  it('is idempotent', async () => {
    const { kit, phone } = await setup();
    const handler = new LogoutHandler(kit.refreshSessions);

    await handler.execute(new LogoutCommand(phone.refreshToken));

    await expect(handler.execute(new LogoutCommand(phone.refreshToken))).resolves.toBeUndefined();
  });

  it.each([undefined, '', 'garbage'])('does nothing for the token %j', async (token) => {
    const { kit } = await setup();
    const familiesBefore = kit.refreshSessions.families.size;

    await new LogoutHandler(kit.refreshSessions).execute(new LogoutCommand(token));

    expect(kit.refreshSessions.families.size).toBe(familiesBefore);
  });
});

describe('LogoutAllHandler', () => {
  it('revokes every family of the user and leaves other users alone', async () => {
    const { kit, phone, laptop, stranger, canRefresh } = await setup();

    await new LogoutAllHandler(kit.refreshSessions).execute(new LogoutAllCommand(USER_ID));

    expect(await canRefresh(phone.refreshToken)).toBe(false);
    expect(await canRefresh(laptop.refreshToken)).toBe(false);
    expect(await canRefresh(stranger.refreshToken)).toBe(true);
  });

  it('succeeds for a user without sessions', async () => {
    const { kit } = await setup();

    await expect(
      new LogoutAllHandler(kit.refreshSessions).execute(
        new LogoutAllCommand('22222222-2222-4222-8222-222222222222'),
      ),
    ).resolves.toBeUndefined();
  });
});
