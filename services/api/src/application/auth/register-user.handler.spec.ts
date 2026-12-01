import { describe, expect, it } from 'vitest';
import { ConsentRequiredError } from '../../domain/errors/consent-required.error.js';
import { EmailTakenError } from '../../domain/errors/email-taken.error.js';
import { InvalidEmailError } from '../../domain/errors/invalid-email.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { InvalidPasswordError } from '../../domain/errors/invalid-password.error.js';
import { parseRefreshToken } from '../../domain/identity/refresh-token.js';
import { FAKE_HASH_PREFIX } from '../testing/counting-password-hasher.fake.js';
import { createAuthTestKit } from '../testing/auth-test-kit.fake.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { RegisterUserCommand } from './register-user.command.js';
import { RegisterUserHandler } from './register-user.handler.js';

const PASSWORD = 'correct horse battery';

function setup() {
  const kit = createAuthTestKit();
  const handler = new RegisterUserHandler(
    kit.accounts,
    kit.passwordHasher,
    kit.ids,
    kit.clock,
    kit.sessions,
  );
  return { kit, handler };
}

const register = (
  overrides: Partial<Record<'email' | 'password' | 'name' | 'org', string>> = {},
  hasConsent = true,
) =>
  new RegisterUserCommand(
    overrides.email ?? ' Anna.Sokolova@Example.com ',
    overrides.password ?? PASSWORD,
    overrides.name ?? ' Анна Соколова ',
    overrides.org ?? 'Northern Loop',
    hasConsent,
  );

describe('RegisterUserHandler', () => {
  it('creates the organization, the user and an owner membership', async () => {
    const { kit, handler } = setup();
    const userId = SequentialIdGenerator.idAt(1);
    const organizationId = SequentialIdGenerator.idAt(2);

    await handler.execute(register());

    expect(kit.accounts.users.get(userId)).toEqual({
      id: userId,
      email: 'anna.sokolova@example.com',
      displayName: 'Анна Соколова',
      passwordHash: `${FAKE_HASH_PREFIX}${PASSWORD}`,
    });
    expect(kit.accounts.organizations.get(organizationId)).toEqual({
      id: organizationId,
      name: 'Northern Loop',
      slug: 'northern-loop-00000000',
    });
    expect(kit.accounts.memberships).toEqual([{ organizationId, userId, role: 'owner' }]);
  });

  it('records when the consent was given: the registration time', async () => {
    const { kit, handler } = setup();

    await handler.execute(register());

    expect(kit.accounts.consentGivenAt.get(SequentialIdGenerator.idAt(1))).toEqual(
      FIXED_CLOCK_START,
    );
  });

  it('refuses a registration without the consent and stores nothing', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(register({}, false))).rejects.toBeInstanceOf(ConsentRequiredError);

    expect(kit.accounts.users.size).toBe(0);
    expect(kit.accounts.organizations.size).toBe(0);
    expect(kit.accounts.memberships).toEqual([]);
    expect(kit.accounts.consentGivenAt.size).toBe(0);
  });

  it('stores the hash of the password, never the password', async () => {
    const { kit, handler } = setup();

    await handler.execute(register());

    expect(kit.passwordHasher.hashCalls).toBe(1);
    const [user] = [...kit.accounts.users.values()];
    expect(user?.passwordHash).not.toBe(PASSWORD);
  });

  it('signs the new user in: access token and a refresh family', async () => {
    const { kit, handler } = setup();

    const opened = await handler.execute(register());

    expect(opened.session.user).toEqual({
      id: SequentialIdGenerator.idAt(1),
      email: 'anna.sokolova@example.com',
      displayName: 'Анна Соколова',
    });
    expect(opened.session.expiresInSeconds).toBe(900);
    const parts = parseRefreshToken(opened.refreshToken);
    expect(kit.refreshSessions.families.get(parts?.familyId ?? '')?.userId).toBe(
      SequentialIdGenerator.idAt(1),
    );
    expect(kit.accessTokens.issued[0]?.issuedAt).toEqual(FIXED_CLOCK_START);
  });

  it('answers EmailTaken for a registered email in any letter case and stores nothing more', async () => {
    const { kit, handler } = setup();
    await handler.execute(register());

    await expect(handler.execute(register({ email: 'ANNA.SOKOLOVA@example.com' }))).rejects.toThrow(
      EmailTakenError,
    );

    expect(kit.accounts.users.size).toBe(1);
    expect(kit.accounts.organizations.size).toBe(1);
    expect(kit.accounts.memberships).toHaveLength(1);
    expect(kit.refreshSessions.families.size).toBe(1);
  });

  it('stores nothing when the transaction fails after the user row', async () => {
    const { kit, handler } = setup();
    kit.accounts.failAfterUserInsert = true;

    await expect(handler.execute(register())).rejects.toThrow('transaction rolled back');

    expect(kit.accounts.users.size).toBe(0);
    expect(kit.accounts.organizations.size).toBe(0);
    expect(kit.accounts.memberships).toEqual([]);
    expect(kit.refreshSessions.families.size).toBe(0);
  });

  it.each([
    ['a short password', { password: 'a'.repeat(11) }, InvalidPasswordError],
    ['a malformed email', { email: 'not-an-email' }, InvalidEmailError],
    ['a blank display name', { name: '   ' }, InvalidNameError],
    ['a blank organization name', { org: '' }, InvalidNameError],
  ])('rejects %s before hashing or storing anything', async (_label, overrides, ErrorClass) => {
    const { kit, handler } = setup();

    await expect(handler.execute(register(overrides))).rejects.toThrow(ErrorClass);

    expect(kit.accounts.users.size).toBe(0);
    expect(kit.refreshSessions.families.size).toBe(0);
  });

  it('does not hash a password that the policy rejects', async () => {
    const { kit, handler } = setup();

    await handler.execute(register({ password: 'short' })).catch(() => undefined);

    expect(kit.passwordHasher.hashCalls).toBe(0);
  });
});
