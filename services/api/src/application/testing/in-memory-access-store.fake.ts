import type { MembershipRole } from '@omniboard/contracts';
import type { OrganizationPlanRecord } from '../billing/organization-plan.js';
import type {
  AccessRepositories,
  AccessUnitOfWork,
  InvitationRecord,
  MemberRecord,
  RoleRecord,
} from '../members/access-unit-of-work.port.js';

interface StoredMembership {
  readonly userId: string;
  readonly role: MembershipRole;
  readonly customRoleId: string | null;
  readonly joinedAt: Date;
}

interface StoredUser {
  readonly email: string;
  readonly displayName: string;
}

type StoredInvitation = InvitationRecord & { readonly organizationId: string };

const JOINED_AT = new Date('2026-11-01T09:00:00.000Z');

/** A plan with generous limits; use `setPlan` to test the seat limit. */
const ROOMY_PLAN: OrganizationPlanRecord = {
  plan: 'business',
  seatCount: 100,
  billingPeriodStart: JOINED_AT,
};

/** In-memory store of organizations, users, memberships, roles and invitations. */
export class InMemoryAccessStore {
  readonly organizations = new Set<string>();
  readonly plans = new Map<string, OrganizationPlanRecord>();
  readonly users = new Map<string, StoredUser>();
  /** `organizationId` → `userId` → membership. */
  readonly memberships = new Map<string, Map<string, StoredMembership>>();
  readonly roles = new Map<string, RoleRecord & { readonly organizationId: string }>();
  readonly invitations = new Map<string, StoredInvitation>();
  /** Organizations locked by the running work, in lock order. */
  readonly lockLog: string[] = [];

  addOrganization(organizationId: string, plan: OrganizationPlanRecord = ROOMY_PLAN): void {
    this.organizations.add(organizationId);
    this.plans.set(organizationId, plan);
    this.memberships.set(organizationId, new Map());
  }

  addUser(userId: string, email = `${userId}@example.com`): void {
    this.users.set(userId, { email, displayName: `Пользователь ${userId.slice(-4)}` });
  }

  addMember(
    organizationId: string,
    userId: string,
    role: MembershipRole,
    customRoleId: string | null = null,
  ): void {
    if (!this.users.has(userId)) this.addUser(userId);
    this.membershipsOf(organizationId).set(userId, {
      userId,
      role,
      customRoleId,
      joinedAt: JOINED_AT,
    });
  }

  addRole(organizationId: string, role: RoleRecord): void {
    this.roles.set(role.id, { ...role, organizationId });
  }

  roleOf(organizationId: string, userId: string): MembershipRole | undefined {
    return this.membershipsOf(organizationId).get(userId)?.role;
  }

  customRoleIdOf(organizationId: string, userId: string): string | null | undefined {
    return this.membershipsOf(organizationId).get(userId)?.customRoleId;
  }

  membershipsOf(organizationId: string): Map<string, StoredMembership> {
    const found = this.memberships.get(organizationId);
    if (found === undefined) throw new Error(`Unknown organization ${organizationId}`);
    return found;
  }

  snapshot(): () => void {
    const memberships = new Map(
      [...this.memberships].map(([organizationId, members]) => [organizationId, new Map(members)]),
    );
    const roles = new Map(this.roles);
    const invitations = new Map(this.invitations);
    return () => {
      this.memberships.clear();
      memberships.forEach((members, organizationId) =>
        this.memberships.set(organizationId, members),
      );
      this.roles.clear();
      roles.forEach((role, id) => this.roles.set(id, role));
      this.invitations.clear();
      invitations.forEach((invitation, id) => this.invitations.set(id, invitation));
    };
  }

  memberRecord(organizationId: string, userId: string): MemberRecord | null {
    const membership = this.memberships.get(organizationId)?.get(userId);
    const user = this.users.get(userId);
    if (membership === undefined || user === undefined) return null;
    const role =
      membership.customRoleId === null ? undefined : this.roles.get(membership.customRoleId);
    return {
      ...membership,
      email: user.email,
      displayName: user.displayName,
      customRolePermissions: role?.permissions ?? null,
    };
  }
}

function repositoriesOver(store: InMemoryAccessStore): AccessRepositories {
  return {
    organizations: {
      lockForUpdate: (organizationId) => {
        store.lockLog.push(organizationId);
        return Promise.resolve(store.organizations.has(organizationId));
      },
    },
    members: {
      find: (organizationId, userId) => Promise.resolve(store.memberRecord(organizationId, userId)),
      findByEmail: (organizationId, email) => {
        const entry = [...store.users].find(([, user]) => user.email === email);
        return Promise.resolve(
          entry === undefined ? null : store.memberRecord(organizationId, entry[0]),
        );
      },
      countOwners: (organizationId) =>
        Promise.resolve(
          [...store.membershipsOf(organizationId).values()].filter((m) => m.role === 'owner')
            .length,
        ),
      listUserIdsWithCustomRole: (organizationId, roleId) =>
        Promise.resolve(
          [...store.membershipsOf(organizationId).values()]
            .filter((m) => m.customRoleId === roleId)
            .map((m) => m.userId),
        ),
      insert: (organizationId, member) => {
        store.membershipsOf(organizationId).set(member.userId, member);
        return Promise.resolve();
      },
      setRole: (organizationId, userId, role, customRoleId) => {
        const current = store.membershipsOf(organizationId).get(userId);
        if (current !== undefined) {
          store.membershipsOf(organizationId).set(userId, { ...current, role, customRoleId });
        }
        return Promise.resolve();
      },
      remove: (organizationId, userId) => {
        store.membershipsOf(organizationId).delete(userId);
        return Promise.resolve();
      },
    },
    roles: {
      find: (organizationId, roleId) => {
        const role = store.roles.get(roleId);
        return Promise.resolve(role?.organizationId === organizationId ? role : null);
      },
      findByNormalizedName: (organizationId, nameNormalized) =>
        Promise.resolve(
          [...store.roles.values()].find(
            (role) =>
              role.organizationId === organizationId && role.nameNormalized === nameNormalized,
          ) ?? null,
        ),
      countUsages: (organizationId, roleId) => {
        const members = [...store.membershipsOf(organizationId).values()].filter(
          (m) => m.customRoleId === roleId,
        ).length;
        const invitations = [...store.invitations.values()].filter(
          (i) => i.organizationId === organizationId && i.customRoleId === roleId,
        ).length;
        return Promise.resolve(members + invitations);
      },
      insert: (organizationId, role) => {
        store.addRole(organizationId, role);
        return Promise.resolve();
      },
      update: (organizationId, role) => {
        store.addRole(organizationId, role);
        return Promise.resolve();
      },
      remove: (_organizationId, roleId) => {
        store.roles.delete(roleId);
        return Promise.resolve();
      },
    },
    invitations: {
      replace: (organizationId, invitation) => {
        for (const [id, existing] of store.invitations) {
          if (existing.organizationId === organizationId && existing.email === invitation.email) {
            store.invitations.delete(id);
          }
        }
        store.invitations.set(invitation.id, { ...invitation, organizationId });
        return Promise.resolve();
      },
      findByTokenHash: (tokenHash) =>
        Promise.resolve(
          [...store.invitations.values()].find(
            (invitation) => invitation.tokenHash === tokenHash,
          ) ?? null,
        ),
      remove: (organizationId, invitationId) => takeInvitation(store, organizationId, invitationId),
      consume: (organizationId, invitationId) =>
        takeInvitation(store, organizationId, invitationId),
      hasPending: (organizationId, email, now) =>
        Promise.resolve(
          [...store.invitations.values()].some(
            (invitation) =>
              invitation.organizationId === organizationId &&
              invitation.email === email &&
              invitation.expiresAt.getTime() > now.getTime(),
          ),
        ),
    },
    users: {
      findEmail: (userId) => Promise.resolve(store.users.get(userId)?.email ?? null),
    },
    plans: { find: (organizationId) => Promise.resolve(store.plans.get(organizationId) ?? null) },
    seats: {
      countMembers: (organizationId) => Promise.resolve(store.membershipsOf(organizationId).size),
      countPendingInvitations: (organizationId, now) =>
        Promise.resolve(
          [...store.invitations.values()].filter(
            (invitation) =>
              invitation.organizationId === organizationId &&
              invitation.expiresAt.getTime() > now.getTime(),
          ).length,
        ),
    },
  };
}

function takeInvitation(
  store: InMemoryAccessStore,
  organizationId: string,
  invitationId: string,
): Promise<boolean> {
  const invitation = store.invitations.get(invitationId);
  if (invitation?.organizationId !== organizationId) return Promise.resolve(false);
  store.invitations.delete(invitationId);
  return Promise.resolve(true);
}

/**
 * Runs work against the store and restores it if the work fails, like a rolled-back transaction.
 */
export class InMemoryAccessUnitOfWork implements AccessUnitOfWork {
  committedRuns = 0;

  constructor(private readonly store: InMemoryAccessStore) {}

  async run<T>(work: (repositories: AccessRepositories) => Promise<T>): Promise<T> {
    const restore = this.store.snapshot();
    try {
      const result = await work(repositoriesOver(this.store));
      this.committedRuns += 1;
      return result;
    } catch (error) {
      restore();
      throw error;
    }
  }
}
