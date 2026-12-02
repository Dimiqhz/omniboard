import type { CurrentUser, MembershipRole, MembershipSummary } from '@omniboard/contracts';
import { EmailTakenError } from '../../domain/errors/email-taken.error.js';
import type { NewAccount } from '../../domain/identity/new-account.js';
import type {
  StoredUserCredentials,
  UserAccountRepository,
} from '../auth/user-account-repository.port.js';

export interface StoredOrganization {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
}

export interface StoredMembership {
  readonly organizationId: string;
  readonly userId: string;
  readonly role: MembershipRole;
}

export class InMemoryUserAccountRepository implements UserAccountRepository {
  readonly users = new Map<string, StoredUserCredentials>();
  readonly organizations = new Map<string, StoredOrganization>();
  readonly memberships: StoredMembership[] = [];
  /** When each registered user consented to data processing. */
  readonly consentGivenAt = new Map<string, Date>();
  /**
   * Makes the next `createWithOrganization` fail after the user row is inserted, to test atomicity.
   */
  failAfterUserInsert = false;

  findCredentialsByEmail(email: string): Promise<StoredUserCredentials | null> {
    const found = [...this.users.values()].find((user) => user.email === email);
    return Promise.resolve(found ?? null);
  }

  findById(userId: string): Promise<CurrentUser | null> {
    const found = this.users.get(userId);
    if (found === undefined) return Promise.resolve(null);
    return Promise.resolve({ id: found.id, email: found.email, displayName: found.displayName });
  }

  listMemberships(userId: string): Promise<MembershipSummary[]> {
    const own = this.memberships
      .filter((membership) => membership.userId === userId)
      .map((membership) => ({
        organizationId: membership.organizationId,
        organizationName: this.organizations.get(membership.organizationId)?.name ?? '',
        role: membership.role,
      }));
    return Promise.resolve(own);
  }

  createWithOrganization(account: NewAccount): Promise<void> {
    const { user, organization, ownerRole } = account;
    const isTaken = [...this.users.values()].some((stored) => stored.email === user.email);
    if (isTaken) return Promise.reject(new EmailTakenError('Email is already registered.'));
    this.users.set(user.id, {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      passwordHash: user.passwordHash,
    });
    if (this.failAfterUserInsert) {
      this.users.delete(user.id);
      return Promise.reject(new Error('transaction rolled back'));
    }
    this.consentGivenAt.set(user.id, user.consentGivenAt);
    this.organizations.set(organization.id, { ...organization });
    this.memberships.push({ organizationId: organization.id, userId: user.id, role: ownerRole });
    return Promise.resolve();
  }

  /** Seeds a user directly, like data that predates passwords (`passwordHash: null`). */
  seedUser(user: StoredUserCredentials): void {
    this.users.set(user.id, user);
  }
}
