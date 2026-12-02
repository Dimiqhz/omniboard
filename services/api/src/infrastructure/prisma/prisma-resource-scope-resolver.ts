import { Inject, Injectable } from '@nestjs/common';
import type { MembershipRole, Permission } from '@omniboard/contracts';
import type { ResourceRef } from '../../application/authorization/resource-ref.js';
import type { ResourceScopeResolver } from '../../application/authorization/resource-scope-resolver.port.js';
import { effectivePermissions } from '../../domain/access/effective-permissions.js';
import type { Prisma, PrismaClient } from './generated/client.js';
import { knownPermissions } from './known-permissions.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

function organizationOwning(
  principalId: string,
  resource: ResourceRef,
): Prisma.OrganizationWhereInput {
  switch (resource.kind) {
    case 'organization':
      return { id: resource.id };
    case 'project':
      return { projects: { some: { id: resource.id } } };
    case 'board':
      return { projects: { some: { boards: { some: { id: resource.id, archivedAt: null } } } } };
    case 'channel':
      return {
        chatChannels: {
          some: {
            id: resource.id,
            OR: [{ kind: 'project' }, { members: { some: { userId: principalId } } }],
          },
        },
      };
    case 'canvas':
      return { projects: { some: { canvases: { some: { id: resource.id } } } } };
  }
}

@Injectable()
export class PrismaResourceScopeResolver implements ResourceScopeResolver {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  /** Reads the membership and its custom role, if any, in one query. */
  async findMemberPermissions(
    principalId: string,
    resource: ResourceRef,
  ): Promise<readonly Permission[] | null> {
    const membership = await this.client.membership.findFirst({
      where: { userId: principalId, organization: organizationOwning(principalId, resource) },
      select: { role: true, customRole: { select: { permissions: true } } },
    });
    if (membership === null) return null;
    const customPermissions =
      membership.customRole === null ? null : knownPermissions(membership.customRole.permissions);
    return effectivePermissions(membership.role, customPermissions);
  }

  /** The principal's system role in the scope where the resource lives. */
  async findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null> {
    const membership = await this.client.membership.findFirst({
      where: { userId: principalId, organization: organizationOwning(principalId, resource) },
      select: { role: true },
    });
    return membership?.role ?? null;
  }
}
