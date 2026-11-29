import { Inject, Injectable } from '@nestjs/common';
import type { MembershipRole } from '@omniboard/contracts';
import type { ResourceRef } from '../../application/authorization/resource-ref.js';
import type { ResourceScopeResolver } from '../../application/authorization/resource-scope-resolver.port.js';
import type { Prisma, PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

/** Relation filter for the organizations that own the resource, so that one query suffices. */
function organizationOwning(resource: ResourceRef): Prisma.OrganizationWhereInput {
  switch (resource.kind) {
    case 'project':
      return { projects: { some: { id: resource.id } } };
    case 'board':
      return { projects: { some: { boards: { some: { id: resource.id, archivedAt: null } } } } };
  }
}

@Injectable()
export class PrismaResourceScopeResolver implements ResourceScopeResolver {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null> {
    const membership = await this.client.membership.findFirst({
      where: { userId: principalId, organization: organizationOwning(resource) },
      select: { role: true },
    });
    return membership?.role ?? null;
  }
}
