import {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  type MembershipRole,
  type Permission,
} from '@omniboard/contracts';

/** Only member and viewer may carry a custom role; admin and owner are system roles. */
export function canHoldCustomRole(role: MembershipRole): boolean {
  return role === 'member' || role === 'viewer';
}

/**
 * Returns a member's permissions in an organization: all for an owner, the custom role's for a
 * member who has one, otherwise those of the system role.
 */
export function effectivePermissions(
  role: MembershipRole,
  customRolePermissions: readonly Permission[] | null,
): readonly Permission[] {
  if (role === 'owner') return PERMISSIONS;
  if (customRolePermissions !== null && canHoldCustomRole(role)) return customRolePermissions;
  return ROLE_PERMISSIONS[role];
}
