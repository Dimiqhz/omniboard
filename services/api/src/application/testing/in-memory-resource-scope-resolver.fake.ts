import type { MembershipRole } from '@omniboard/contracts';
import type { ResourceRef } from '../authorization/resource-ref.js';
import type { ResourceScopeResolver } from '../authorization/resource-scope-resolver.port.js';

/**
 * Maps resources to an organization, and (organization, principal) to a role and its custom role.
 */
export class InMemoryResourceScopeResolver implements ResourceScopeResolver {
  private readonly organizationByResource = new Map<string, string>();
  private readonly roleByMembership = new Map<string, MembershipRole>();
  private readonly participantsByResource = new Map<string, ReadonlySet<string>>();
  /** Every lookup, in order. */
  readonly lookups: { principalId: string; resource: ResourceRef }[] = [];

  /** `participantIds` restricts the resource to these people, like a direct channel. */
  addResource(
    resource: ResourceRef,
    organizationId: string,
    participantIds?: readonly string[],
  ): void {
    const key = `${resource.kind}:${resource.id}`;
    this.organizationByResource.set(key, organizationId);
    if (participantIds !== undefined) this.participantsByResource.set(key, new Set(participantIds));
  }

  addMembership(organizationId: string, principalId: string, role: MembershipRole): void {
    this.roleByMembership.set(`${organizationId}:${principalId}`, role);
  }

  findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null> {
    this.lookups.push({ principalId, resource });
    const key = `${resource.kind}:${resource.id}`;
    const organizationId = this.organizationByResource.get(key);
    if (organizationId === undefined) return Promise.resolve(null);
    const participants = this.participantsByResource.get(key);
    if (participants !== undefined && !participants.has(principalId)) return Promise.resolve(null);
    return Promise.resolve(this.roleByMembership.get(`${organizationId}:${principalId}`) ?? null);
  }
}
