import { ConsentRequiredError } from '../errors/consent-required.error.js';
import { normalizeName } from '../name/normalize-name.js';
import { parseEmail } from './email-address.js';
import { buildOrganizationSlug } from './organization-slug.js';

export const DISPLAY_NAME_MAX_LENGTH = 80;
export const ORGANIZATION_NAME_MAX_LENGTH = 80;
const SLUG_SUFFIX_LENGTH = 8;

export interface NewAccountInput {
  readonly userId: string;
  readonly organizationId: string;
  /** Random text for the slug; its first characters are used, with dashes dropped. */
  readonly slugEntropy: string;
  readonly email: string;
  readonly displayName: string;
  readonly organizationName: string;
  readonly passwordHash: string;
  /** Whether the person consented to personal data processing; required for registration. */
  readonly hasConsent: boolean;
  readonly now: Date;
}

/**
 * What registration stores in one transaction: an organization and its first user, who is the
 * owner.
 */
export interface NewAccount {
  readonly organization: { readonly id: string; readonly name: string; readonly slug: string };
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly displayName: string;
    readonly passwordHash: string;
    readonly createdAt: Date;
    readonly consentGivenAt: Date;
  };
  readonly ownerRole: 'owner';
}

/**
 * Validates and normalizes the registration input. Throws `InvalidEmailError`, `InvalidNameError`,
 * or `ConsentRequiredError` when consent was not given.
 */
export function createNewAccount(input: NewAccountInput): NewAccount {
  if (!input.hasConsent) throw new ConsentRequiredError('Consent to data processing is required.');
  const organizationName = normalizeName(
    input.organizationName,
    ORGANIZATION_NAME_MAX_LENGTH,
    'Organization name',
  );
  const suffix = input.slugEntropy.replaceAll('-', '').slice(0, SLUG_SUFFIX_LENGTH);
  return {
    organization: {
      id: input.organizationId,
      name: organizationName,
      slug: buildOrganizationSlug(organizationName, suffix),
    },
    user: {
      id: input.userId,
      email: parseEmail(input.email),
      displayName: normalizeName(input.displayName, DISPLAY_NAME_MAX_LENGTH, 'Display name'),
      passwordHash: input.passwordHash,
      createdAt: input.now,
      consentGivenAt: input.now,
    },
    ownerRole: 'owner',
  };
}
