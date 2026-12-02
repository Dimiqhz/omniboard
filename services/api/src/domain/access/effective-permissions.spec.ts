import { MEMBERSHIP_ROLES, PERMISSIONS, ROLE_PERMISSIONS } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { canHoldCustomRole, effectivePermissions } from './effective-permissions.js';

describe('effectivePermissions', () => {
  it.each(MEMBERSHIP_ROLES)('gives %s its system permissions without a custom role', (role) => {
    expect(effectivePermissions(role, null)).toEqual(ROLE_PERMISSIONS[role]);
  });

  it('gives an owner everything, whatever a custom role says', () => {
    expect(effectivePermissions('owner', ['board:view'])).toEqual(PERMISSIONS);
  });

  it.each(['member', 'viewer'] as const)(
    'replaces the permissions of a %s with the custom role',
    (role) => {
      expect(effectivePermissions(role, ['users:view'])).toEqual(['users:view']);
    },
  );

  it('lets a custom role be empty: the member then may do nothing', () => {
    expect(effectivePermissions('member', [])).toEqual([]);
  });

  it('ignores a custom role on an admin: admin is a system role', () => {
    expect(effectivePermissions('admin', ['board:view'])).toEqual(ROLE_PERMISSIONS.admin);
  });
});

describe('canHoldCustomRole', () => {
  it.each([
    ['owner', false],
    ['admin', false],
    ['member', true],
    ['viewer', true],
  ] as const)('%s: %s', (role, expected) => {
    expect(canHoldCustomRole(role)).toBe(expected);
  });
});
