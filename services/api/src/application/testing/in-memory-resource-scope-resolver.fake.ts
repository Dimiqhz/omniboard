import type { MembershipRole } from '@omniboard/contracts';
import type { ResourceRef } from '../authorization/resource-ref.js';
import type { ResourceScopeResolver } from '../authorization/resource-scope-resolver.port.js';

/**
 * Maps resources to an organization, and (organization, principal) to a role and its custom role.
 */
export class InMemoryResourceScopeResolver implements ResourceScopeResolver {
  private readonly organizationByResource = new Map<string, string>();
  private readonly roleByMembership = new Map<string, MembershipRole>();
  /** Every lookup, in order. */
  readonly lookups: { principalId: string; resource: ResourceRef }[] = [];

  addResource(resource: ResourceRef, organizationId: string): void {
    this.organizationByResource.set(`${resource.kind}:${resource.id}`, organizationId);
  }

  addMembership(organizationId: string, principalId: string, role: MembershipRole): void {
    this.roleByMembership.set(`${organizationId}:${principalId}`, role);
  }

  findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null> {
    this.lookups.push({ principalId, resource });
    const organizationId = this.organizationByResource.get(`${resource.kind}:${resource.id}`);
    if (organizationId === undefined) return Promise.resolve(null);
    return Promise.resolve(this.roleByMembership.get(`${organizationId}:${principalId}`) ?? null);
  }
}
