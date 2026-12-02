import type { MembershipRole } from '../membership/membership-role.js';
import { PERMISSIONS, type Permission } from './permission.js';

/**
 * Permissions of the system roles. A member can change the board, canvas and chat; a viewer can
 * only view them.
 */
export const ROLE_PERMISSIONS: Readonly<Record<MembershipRole, readonly Permission[]>> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  member: [
    'board:view',
    'board:update',
    'canvas:view',
    'canvas:update',
    'chat:view',
    'chat:update',
  ],
  viewer: ['board:view', 'canvas:view', 'chat:view'],
};

export function hasPermission(role: MembershipRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}
