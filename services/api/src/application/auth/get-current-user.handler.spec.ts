import { describe, expect, it } from 'vitest';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { createAuthTestKit } from '../testing/auth-test-kit.fake.js';
import { GetCurrentUserHandler } from './get-current-user.handler.js';
import { GetCurrentUserQuery } from './get-current-user.query.js';

const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

describe('GetCurrentUserHandler', () => {
  it('returns id, email and display name without the password hash', async () => {
    const kit = createAuthTestKit();
    kit.accounts.seedUser({
      id: USER_ID,
      email: 'anna@example.com',
      displayName: 'Анна Соколова',
      passwordHash: 'secret-hash',
    });

    const user = await new GetCurrentUserHandler(kit.accounts).execute(
      new GetCurrentUserQuery(USER_ID),
    );

    expect(user).toEqual({ id: USER_ID, email: 'anna@example.com', displayName: 'Анна Соколова' });
  });

  it('rejects a user that no longer exists as an invalid session', async () => {
    const kit = createAuthTestKit();

    await expect(
      new GetCurrentUserHandler(kit.accounts).execute(new GetCurrentUserQuery(USER_ID)),
    ).rejects.toThrow(InvalidSessionError);
  });
});
