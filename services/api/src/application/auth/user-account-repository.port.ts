import type { CurrentUser, MembershipSummary } from '@omniboard/contracts';
import type { NewAccount } from '../../domain/identity/new-account.js';

export interface StoredUserCredentials extends CurrentUser {
  /** `null` for a user created without a password (seed data); such a user cannot log in. */
  readonly passwordHash: string | null;
}

export interface UserAccountRepository {
  /** `email` must already be normalized. */
  findCredentialsByEmail(email: string): Promise<StoredUserCredentials | null>;

  findById(userId: string): Promise<CurrentUser | null>;

  /**
   * The user's own organizations only, oldest membership first (ties by organization id), at most
   * `MEMBERSHIPS_MAX_COUNT`.
   */
  listMemberships(userId: string): Promise<MembershipSummary[]>;

  /**
   * Stores the organization, the user and the owner membership in one transaction. Throws
   * `EmailTakenError` when the email is already registered.
   */
  createWithOrganization(account: NewAccount): Promise<void>;
}

export const USER_ACCOUNT_REPOSITORY = Symbol('USER_ACCOUNT_REPOSITORY');
