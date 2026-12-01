import { describe, expect, it } from 'vitest';

import { MEMBERSHIP_ROLES, type MembershipRole } from '../membership/membership-role.js';
import { PERMISSIONS, permissionSchema, type Permission } from './permission.js';
import { ROLE_PERMISSIONS, hasPermission } from './role-permissions.js';

const expectedMatrix: Record<MembershipRole, Record<Permission, boolean>> = {
  owner: {
    'board:read': true,
    'board:manage': true,
    'card:write': true,
    'chat:read': true,
    'chat:write': true,
    'channel:manage': true,
  },
  admin: {
    'board:read': true,
    'board:manage': true,
    'card:write': true,
    'chat:read': true,
    'chat:write': true,
    'channel:manage': true,
  },
  member: {
    'board:read': true,
    'board:manage': false,
    'card:write': true,
    'chat:read': true,
    'chat:write': true,
    'channel:manage': false,
  },
  viewer: {
    'board:read': true,
    'board:manage': false,
    'card:write': false,
    'chat:read': true,
    'chat:write': false,
    'channel:manage': false,
  },
};

describe('hasPermission', () => {
  for (const role of MEMBERSHIP_ROLES) {
    for (const permission of PERMISSIONS) {
      const expected = expectedMatrix[role][permission];
      it(`${role} ${expected ? 'has' : 'lacks'} ${permission}`, () => {
        expect(hasPermission(role, permission)).toBe(expected);
      });
    }
  }

  it('covers every role and permission in the expected matrix', () => {
    expect(Object.keys(expectedMatrix).sort()).toEqual([...MEMBERSHIP_ROLES].sort());
    for (const role of MEMBERSHIP_ROLES) {
      expect(Object.keys(expectedMatrix[role]).sort()).toEqual([...PERMISSIONS].sort());
    }
  });

  it('grants only permissions that exist', () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const permission of ROLE_PERMISSIONS[role]) {
        expect(permissionSchema.safeParse(permission).success).toBe(true);
      }
    }
  });
});

describe('permissionSchema', () => {
  it('rejects an unknown permission', () => {
    expect(permissionSchema.safeParse('board:delete').success).toBe(false);
  });
});
