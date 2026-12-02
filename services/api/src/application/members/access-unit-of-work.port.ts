import type { MembershipRole, Permission } from '@omniboard/contracts';
import type { OrganizationPlanReader, SeatUsageReader } from '../billing/plan-usage.port.js';

export interface MemberRecord {
  readonly userId: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: MembershipRole;
  readonly customRoleId: string | null;
  /** Permissions of the custom role; `null` without one. */
  readonly customRolePermissions: readonly Permission[] | null;
  readonly joinedAt: Date;
}

export interface RoleRecord {
  readonly id: string;
  readonly name: string;
  readonly nameNormalized: string;
  readonly permissions: readonly Permission[];
  readonly createdAt: Date;
}

export interface InvitationRecord {
  readonly id: string;
  readonly email: string;
  readonly role: MembershipRole;
  readonly customRoleId: string | null;
  /** SHA-256 of the token; the token itself is never stored. */
  readonly tokenHash: string;
  /** `null` once the inviter's account is gone. */
  readonly invitedById: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export interface OrganizationLock {
  /**
   * Locks the organization row until the transaction ends, serializing changes to its memberships,
   * roles and invitations; returns `false` if it does not exist. Lock order: organizations, then
   * memberships; never boards or cards.
   */
  lockForUpdate(organizationId: string): Promise<boolean>;
}

export interface MemberStore {
  find(organizationId: string, userId: string): Promise<MemberRecord | null>;

  findByEmail(organizationId: string, email: string): Promise<MemberRecord | null>;

  countOwners(organizationId: string): Promise<number>;

  /** Ids of the members holding the custom role. */
  listUserIdsWithCustomRole(organizationId: string, roleId: string): Promise<readonly string[]>;

  insert(organizationId: string, member: NewMembership): Promise<void>;

  setRole(
    organizationId: string,
    userId: string,
    role: MembershipRole,
    customRoleId: string | null,
  ): Promise<void>;

  remove(organizationId: string, userId: string): Promise<void>;
}

export interface NewMembership {
  readonly userId: string;
  readonly role: MembershipRole;
  readonly customRoleId: string | null;
  readonly joinedAt: Date;
}

export interface RoleStore {
  find(organizationId: string, roleId: string): Promise<RoleRecord | null>;

  findByNormalizedName(organizationId: string, nameNormalized: string): Promise<RoleRecord | null>;

  /** Counts members and pending invitations that reference the role. */
  countUsages(organizationId: string, roleId: string): Promise<number>;

  insert(organizationId: string, role: RoleRecord): Promise<void>;

  update(organizationId: string, role: RoleRecord): Promise<void>;

  remove(organizationId: string, roleId: string): Promise<void>;
}

export interface InvitationStore {
  /** Stores the invitation, replacing any pending one for the same email (re-inviting resends). */
  replace(organizationId: string, invitation: InvitationRecord): Promise<void>;

  findByTokenHash(
    tokenHash: string,
  ): Promise<(InvitationRecord & { organizationId: string }) | null>;

  /** Returns `true` when the invitation existed in this organization. */
  remove(organizationId: string, invitationId: string): Promise<boolean>;

  /** Returns `true` when this call consumed the invitation; a token works once. */
  consume(organizationId: string, invitationId: string): Promise<boolean>;

  /** Returns `true` when the email has an invitation not expired at `now`. */
  hasPending(organizationId: string, email: string, now: Date): Promise<boolean>;
}

export interface UserLookup {
  findEmail(userId: string): Promise<string | null>;
}

export interface AccessRepositories {
  readonly organizations: OrganizationLock;
  readonly members: MemberStore;
  readonly roles: RoleStore;
  readonly invitations: InvitationStore;
  readonly users: UserLookup;
  /**
   * Plan and seats taken; read under the organization lock, together with the write that takes a
   * seat.
   */
  readonly plans: OrganizationPlanReader;
  readonly seats: SeatUsageReader;
}

export interface AccessUnitOfWork {
  /**
   * Runs `work` in one transaction; on error all writes are rolled back and the error is rethrown.
   * Events are published after it returns.
   */
  run<T>(work: (repositories: AccessRepositories) => Promise<T>): Promise<T>;
}

export const ACCESS_UNIT_OF_WORK = Symbol('ACCESS_UNIT_OF_WORK');
