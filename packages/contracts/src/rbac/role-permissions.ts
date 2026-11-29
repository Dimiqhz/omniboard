import type { MembershipRole } from '../membership/membership-role.js';
import { PERMISSIONS, type Permission } from './permission.js';

export const ROLE_PERMISSIONS: Readonly<Record<MembershipRole, readonly Permission[]>> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  member: ['board:read', 'card:write'],
  viewer: ['board:read'],
};

export function hasPermission(role: MembershipRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
