import type { MembershipRole } from '@omniboard/contracts';
import type { ResourceRef } from './resource-ref.js';

export interface ResourceScopeResolver {
  /**
   * The principal's role in the organization that owns the resource; `resource.id` must be a
   * well-formed UUID. Returns `null` both for a missing or archived resource and for a non-member,
   * and the two cases must stay indistinguishable.
   */
  findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null>;
}

export const RESOURCE_SCOPE_RESOLVER = Symbol('RESOURCE_SCOPE_RESOLVER');
