import { describe, expect, it } from 'vitest';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { createAuthTestKit } from '../testing/auth-test-kit.fake.js';
import { GetCurrentUserProfileHandler } from './get-current-user-profile.handler.js';
import { GetCurrentUserProfileQuery } from './get-current-user-profile.query.js';

const USER_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const OTHER_USER_ID = '3d7f1a52-8c64-4e09-a1b7-5e2c9d0f4a68';
const NORTH_ID = '5a1e0c3d-9b7f-4c2a-8d41-3f6e7a9b0c12';
const SOUTH_ID = 'c4e8a2b6-7d13-4f50-9a8e-1b6d3c5f7e20';

function seededKit() {
  const kit = createAuthTestKit();
  kit.accounts.seedUser({
    id: USER_ID,
    email: 'anna@example.com',
    displayName: 'Анна Соколова',
    passwordHash: 'secret-hash',
  });
  kit.accounts.organizations.set(NORTH_ID, {
    id: NORTH_ID,
    name: 'Северный контур',
    slug: 'north',
  });
  kit.accounts.organizations.set(SOUTH_ID, { id: SOUTH_ID, name: 'Южный цех', slug: 'south' });
  return kit;
}

describe('GetCurrentUserProfileHandler', () => {
  it('returns the identity with the user memberships and no password hash', async () => {
    const kit = seededKit();
    kit.accounts.memberships.push(
      { organizationId: NORTH_ID, userId: USER_ID, role: 'owner' },
      { organizationId: SOUTH_ID, userId: USER_ID, role: 'viewer' },
    );

    const profile = await new GetCurrentUserProfileHandler(kit.accounts).execute(
      new GetCurrentUserProfileQuery(USER_ID),
    );

    expect(profile).toEqual({
      id: USER_ID,
      email: 'anna@example.com',
      displayName: 'Анна Соколова',
      memberships: [
        { organizationId: NORTH_ID, organizationName: 'Северный контур', role: 'owner' },
        { organizationId: SOUTH_ID, organizationName: 'Южный цех', role: 'viewer' },
      ],
    });
  });

  it('does not list memberships of other users', async () => {
    const kit = seededKit();
    kit.accounts.memberships.push(
      { organizationId: NORTH_ID, userId: USER_ID, role: 'admin' },
      { organizationId: SOUTH_ID, userId: OTHER_USER_ID, role: 'owner' },
    );

    const profile = await new GetCurrentUserProfileHandler(kit.accounts).execute(
      new GetCurrentUserProfileQuery(USER_ID),
    );

    expect(profile.memberships.map((membership) => membership.organizationId)).toEqual([NORTH_ID]);
  });

  it('returns an empty list for a user without memberships', async () => {
    const kit = seededKit();

    const profile = await new GetCurrentUserProfileHandler(kit.accounts).execute(
      new GetCurrentUserProfileQuery(USER_ID),
    );

    expect(profile.memberships).toEqual([]);
  });

  it('rejects a user that no longer exists as an invalid session', async () => {
    const kit = createAuthTestKit();

    await expect(
      new GetCurrentUserProfileHandler(kit.accounts).execute(
        new GetCurrentUserProfileQuery(USER_ID),
      ),
    ).rejects.toThrow(InvalidSessionError);
  });
});
