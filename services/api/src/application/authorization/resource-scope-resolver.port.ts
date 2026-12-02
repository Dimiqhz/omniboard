import type { MembershipRole, Permission } from '@omniboard/contracts';
import type { ResourceRef } from './resource-ref.js';

export interface ResourceScopeResolver {
  /**
   * The principal's permissions in the organization owning the resource, from the custom role if
   * any, else the system role. Returns `null` both for a missing or archived resource and for a
   * non-member, which must stay indistinguishable; `resource.id` is a well-formed UUID.
   */
  findMemberPermissions(
    principalId: string,
    resource: ResourceRef,
  ): Promise<readonly Permission[] | null>;

  /**
   * The system role alone, without the custom role. Never use it to authorize an action;
   * `AuthorizeAction` checks permissions.
   */
  findMemberRole(principalId: string, resource: ResourceRef): Promise<MembershipRole | null>;
}

export const RESOURCE_SCOPE_RESOLVER = Symbol('RESOURCE_SCOPE_RESOLVER');
