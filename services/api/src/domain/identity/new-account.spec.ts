import { describe, expect, it } from 'vitest';
import { ConsentRequiredError } from '../errors/consent-required.error.js';
import { InvalidEmailError } from '../errors/invalid-email.error.js';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import {
  DISPLAY_NAME_MAX_LENGTH,
  ORGANIZATION_NAME_MAX_LENGTH,
  createNewAccount,
  type NewAccountInput,
} from './new-account.js';

const NOW = new Date('2026-11-27T09:00:00.000Z');
const input: NewAccountInput = {
  userId: '00000000-0000-4000-8000-000000000001',
  organizationId: '00000000-0000-4000-8000-000000000002',
  slugEntropy: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  email: ' Anna.Sokolova@Example.com ',
  displayName: '  Анна Соколова ',
  organizationName: ' Northern Loop ',
  passwordHash: 'hash',
  hasConsent: true,
  now: NOW,
};

describe('createNewAccount', () => {
  it('refuses an account without the consent to data processing', () => {
    expect(() => createNewAccount({ ...input, hasConsent: false })).toThrow(ConsentRequiredError);
  });

  it('builds the organization, the user and the owner role from normalized input', () => {
    expect(createNewAccount(input)).toEqual({
      organization: {
        id: input.organizationId,
        name: 'Northern Loop',
        slug: 'northern-loop-9b2e4c70',
      },
      user: {
        id: input.userId,
        email: 'anna.sokolova@example.com',
        displayName: 'Анна Соколова',
        passwordHash: 'hash',
        createdAt: NOW,
        consentGivenAt: NOW,
      },
      ownerRole: 'owner',
    });
  });

  it('rejects a malformed email', () => {
    expect(() => createNewAccount({ ...input, email: 'nope' })).toThrow(InvalidEmailError);
  });

  it.each([
    ['display name', { displayName: '   ' }],
    ['display name', { displayName: 'я'.repeat(DISPLAY_NAME_MAX_LENGTH + 1) }],
    ['organization name', { organizationName: '' }],
    ['organization name', { organizationName: 'я'.repeat(ORGANIZATION_NAME_MAX_LENGTH + 1) }],
  ])('rejects an invalid %s', (_label, override) => {
    expect(() => createNewAccount({ ...input, ...override })).toThrow(InvalidNameError);
  });

  it('accepts names of exactly the maximum length', () => {
    const account = createNewAccount({
      ...input,
      displayName: 'я'.repeat(DISPLAY_NAME_MAX_LENGTH),
      organizationName: 'я'.repeat(ORGANIZATION_NAME_MAX_LENGTH),
    });

    expect(account.user.displayName).toHaveLength(DISPLAY_NAME_MAX_LENGTH);
  });
});
