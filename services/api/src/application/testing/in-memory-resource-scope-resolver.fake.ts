import { type MembershipRole, type Permission } from '@omniboard/contracts';
import { effectivePermissions } from '../../domain/access/effective-permissions.js';
import type { ResourceRef } from '../authorization/resource-ref.js';
import type { ResourceScopeResolver } from '../authorization/resource-scope-resolver.port.js';

/**
 * Maps resources to an organization, and (organization, principal) to a role and its custom role.
 */
export class InMemoryResourceScopeResolver implements ResourceScopeResolver {
  private readonly organizationByResource = new Map<string, string>();
  private readonly permissionsByMembership = new Map<string, readonly Permission[]>();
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

  /** `customRolePermissions` represents the custom role of a member or viewer. */
  addMembership(
    organizationId: string,
    principalId: string,
    role: MembershipRole,
    customRolePermissions: readonly Permission[] | null = null,
  ): void {
    this.roleByMembership.set(`${organizationId}:${principalId}`, role);
    this.permissionsByMembership.set(
      `${organizationId}:${principalId}`,
      effectivePermissions(role, customRolePermissions),
    );
  }

  findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null> {
    const organizationId = this.organizationOfMember(principalId, resource);
    if (organizationId === undefined) return Promise.resolve(null);
    return Promise.resolve(this.roleByMembership.get(`${organizationId}:${principalId}`) ?? null);
  }

  findMemberPermissions(
    principalId: string,
    resource: ResourceRef,
  ): Promise<readonly Permission[] | null> {
    const organizationId = this.organizationOfMember(principalId, resource);
    if (organizationId === undefined) return Promise.resolve(null);
    return Promise.resolve(
      this.permissionsByMembership.get(`${organizationId}:${principalId}`) ?? null,
    );
  }

  private organizationOfMember(principalId: string, resource: ResourceRef): string | undefined {
    this.lookups.push({ principalId, resource });
    if (resource.kind === 'organization') return resource.id;
    const key = `${resource.kind}:${resource.id}`;
    const participants = this.participantsByResource.get(key);
    if (participants !== undefined && !participants.has(principalId)) return undefined;
    return this.organizationByResource.get(key);
  }
}
