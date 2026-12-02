import { describe, expect, it } from 'vitest';

import { MEMBERSHIP_ROLES, type MembershipRole } from '../membership/membership-role.js';
import { validatePermissionSet } from './permission-dependencies.js';
import { PERMISSIONS, permissionSchema, type Permission } from './permission.js';
import { ROLE_PERMISSIONS, hasPermission } from './role-permissions.js';

const MEMBER_GRANTS: readonly Permission[] = [
  'board:view',
  'board:update',
  'canvas:view',
  'canvas:update',
  'chat:view',
  'chat:update',
];
const VIEWER_GRANTS: readonly Permission[] = ['board:view', 'canvas:view', 'chat:view'];

const expectedGrants: Record<MembershipRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  member: MEMBER_GRANTS,
  viewer: VIEWER_GRANTS,
};

describe('hasPermission', () => {
  for (const role of MEMBERSHIP_ROLES) {
    for (const permission of PERMISSIONS) {
      const expected = expectedGrants[role].includes(permission);
      it(`${role} ${expected ? 'has' : 'lacks'} ${permission}`, () => {
        expect(hasPermission(role, permission)).toBe(expected);
      });
    }
  }

  it('covers every role in the expected table', () => {
    expect(Object.keys(expectedGrants).sort()).toEqual([...MEMBERSHIP_ROLES].sort());
  });

  it('grants only permissions that exist', () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) {
        expect(permissionSchema.safeParse(permission).success).toBe(true);
      }
    }
  });

  it.each(MEMBERSHIP_ROLES)('gives %s a set that keeps the dependencies', (role) => {
    expect(validatePermissionSet(ROLE_PERMISSIONS[role])).toEqual({ isValid: true });
  });

  it('keeps the roles nested: a viewer can do what a member can only look at', () => {
    for (const permission of VIEWER_GRANTS) {
      expect(hasPermission('member', permission)).toBe(true);
    }
  });
});
