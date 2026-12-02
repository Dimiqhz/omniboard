import { Inject, Injectable } from '@nestjs/common';
import type { Role } from '@omniboard/contracts';
import type { RoleDirectory } from '../../application/roles/role-directory.port.js';
import type { PrismaClient } from './generated/client.js';
import { knownPermissions } from './known-permissions.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

@Injectable()
export class PrismaRoleDirectory implements RoleDirectory {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async list(organizationId: string): Promise<readonly Role[]> {
    const rows = await this.client.organizationRole.findMany({
      where: { organizationId },
      orderBy: [{ nameNormalized: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        permissions: true,
        createdAt: true,
        _count: { select: { memberships: true } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      permissions: knownPermissions(row.permissions),
      memberCount: row._count.memberships,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async isNameAvailable(
    organizationId: string,
    nameNormalized: string,
    exceptRoleId: string | undefined,
  ): Promise<boolean> {
    const clash = await this.client.organizationRole.findFirst({
      where: {
        organizationId,
        nameNormalized,
        ...(exceptRoleId === undefined ? {} : { id: { not: exceptRoleId } }),
      },
      select: { id: true },
    });
    return clash === null;
  }
}
