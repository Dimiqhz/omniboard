import type {
  InvitationRecord,
  InvitationStore,
  MemberRecord,
  MemberStore,
  NewMembership,
  OrganizationLock,
  RoleRecord,
  RoleStore,
  UserLookup,
} from '../../application/members/access-unit-of-work.port.js';
import type { Prisma } from './generated/client.js';
import { knownPermissions } from './known-permissions.js';

const MEMBER_SELECT = {
  userId: true,
  role: true,
  customRoleId: true,
  joinedAt: true,
  user: { select: { email: true, displayName: true } },
  customRole: { select: { permissions: true } },
} satisfies Prisma.MembershipSelect;

type MemberRow = Prisma.MembershipGetPayload<{ select: typeof MEMBER_SELECT }>;

function toMemberRecord(row: MemberRow): MemberRecord {
  return {
    userId: row.userId,
    email: row.user.email,
    displayName: row.user.displayName,
    role: row.role,
    customRoleId: row.customRoleId,
    customRolePermissions:
      row.customRole === null ? null : knownPermissions(row.customRole.permissions),
    joinedAt: row.joinedAt,
  };
}

export class PrismaOrganizationLock implements OrganizationLock {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async lockForUpdate(organizationId: string): Promise<boolean> {
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
    return rows.length > 0;
  }
}

export class PrismaMemberStore implements MemberStore {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async find(organizationId: string, userId: string): Promise<MemberRecord | null> {
    const row = await this.db.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: MEMBER_SELECT,
    });
    return row === null ? null : toMemberRecord(row);
  }

  async findByEmail(organizationId: string, email: string): Promise<MemberRecord | null> {
    const row = await this.db.membership.findFirst({
      where: { organizationId, user: { email } },
      select: MEMBER_SELECT,
    });
    return row === null ? null : toMemberRecord(row);
  }

  countOwners(organizationId: string): Promise<number> {
    return this.db.membership.count({ where: { organizationId, role: 'owner' } });
  }

  async listUserIdsWithCustomRole(
    organizationId: string,
    roleId: string,
  ): Promise<readonly string[]> {
    const rows = await this.db.membership.findMany({
      where: { organizationId, customRoleId: roleId },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }

  async insert(organizationId: string, member: NewMembership): Promise<void> {
    await this.db.membership.create({
      data: {
        organizationId,
        userId: member.userId,
        role: member.role,
        customRoleId: member.customRoleId,
        joinedAt: member.joinedAt,
      },
    });
  }

  async setRole(
    organizationId: string,
    userId: string,
    role: MemberRecord['role'],
    customRoleId: string | null,
  ): Promise<void> {
    await this.db.membership.update({
      where: { organizationId_userId: { organizationId, userId } },
      data: { role, customRoleId },
    });
  }

  async remove(organizationId: string, userId: string): Promise<void> {
    await this.db.membership.delete({
      where: { organizationId_userId: { organizationId, userId } },
    });
  }
}

export class PrismaRoleStore implements RoleStore {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async find(organizationId: string, roleId: string): Promise<RoleRecord | null> {
    const row = await this.db.organizationRole.findFirst({ where: { id: roleId, organizationId } });
    return row === null ? null : toRoleRecord(row);
  }

  async findByNormalizedName(
    organizationId: string,
    nameNormalized: string,
  ): Promise<RoleRecord | null> {
    const row = await this.db.organizationRole.findUnique({
      where: { organizationId_nameNormalized: { organizationId, nameNormalized } },
    });
    return row === null ? null : toRoleRecord(row);
  }

  async countUsages(organizationId: string, roleId: string): Promise<number> {
    const where = { organizationId, customRoleId: roleId };
    const [members, invitations] = await Promise.all([
      this.db.membership.count({ where }),
      this.db.invitation.count({ where }),
    ]);
    return members + invitations;
  }

  async insert(organizationId: string, role: RoleRecord): Promise<void> {
    await this.db.organizationRole.create({
      data: {
        id: role.id,
        organizationId,
        name: role.name,
        nameNormalized: role.nameNormalized,
        permissions: [...role.permissions],
        createdAt: role.createdAt,
      },
    });
  }

  async update(organizationId: string, role: RoleRecord): Promise<void> {
    await this.db.organizationRole.update({
      where: { organizationId_id: { organizationId, id: role.id } },
      data: {
        name: role.name,
        nameNormalized: role.nameNormalized,
        permissions: [...role.permissions],
      },
    });
  }

  async remove(organizationId: string, roleId: string): Promise<void> {
    await this.db.organizationRole.delete({
      where: { organizationId_id: { organizationId, id: roleId } },
    });
  }
}

function toRoleRecord(row: Prisma.OrganizationRoleGetPayload<object>): RoleRecord {
  return {
    id: row.id,
    name: row.name,
    nameNormalized: row.nameNormalized,
    permissions: knownPermissions(row.permissions),
    createdAt: row.createdAt,
  };
}

export class PrismaInvitationStore implements InvitationStore {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async replace(organizationId: string, invitation: InvitationRecord): Promise<void> {
    await this.db.invitation.deleteMany({ where: { organizationId, email: invitation.email } });
    await this.db.invitation.create({
      data: {
        id: invitation.id,
        organizationId,
        email: invitation.email,
        role: invitation.role,
        customRoleId: invitation.customRoleId,
        tokenHash: invitation.tokenHash,
        invitedById: invitation.invitedById,
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt,
      },
    });
  }

  async findByTokenHash(
    tokenHash: string,
  ): Promise<(InvitationRecord & { organizationId: string }) | null> {
    const row = await this.db.invitation.findUnique({ where: { tokenHash } });
    if (row === null) return null;
    return {
      id: row.id,
      organizationId: row.organizationId,
      email: row.email,
      role: row.role,
      customRoleId: row.customRoleId,
      tokenHash: row.tokenHash,
      invitedById: row.invitedById,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  remove(organizationId: string, invitationId: string): Promise<boolean> {
    return this.deleteOne(organizationId, invitationId);
  }

  consume(organizationId: string, invitationId: string): Promise<boolean> {
    return this.deleteOne(organizationId, invitationId);
  }

  async hasPending(organizationId: string, email: string, now: Date): Promise<boolean> {
    const count = await this.db.invitation.count({
      where: { organizationId, email, expiresAt: { gt: now } },
    });
    return count > 0;
  }

  private async deleteOne(organizationId: string, invitationId: string): Promise<boolean> {
    const { count } = await this.db.invitation.deleteMany({
      where: { id: invitationId, organizationId },
    });
    return count === 1;
  }
}

export class PrismaUserLookup implements UserLookup {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async findEmail(userId: string): Promise<string | null> {
    const user = await this.db.user.findUnique({ where: { id: userId }, select: { email: true } });
    return user?.email ?? null;
  }
}
