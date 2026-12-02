import { describe, expect, it } from 'vitest';

import {
  PERMISSION_DEPENDENCIES,
  permissionSetSchema,
  validatePermissionSet,
} from './permission-dependencies.js';
import {
  PERMISSION_SECTIONS,
  PERMISSIONS,
  actionOf,
  sectionOf,
  type Permission,
} from './permission.js';

describe('PERMISSION_DEPENDENCIES', () => {
  it('lets every view stand alone', () => {
    for (const section of PERMISSION_SECTIONS) {
      expect(PERMISSION_DEPENDENCIES.get(`${section}:view`)).toEqual([]);
    }
  });

  it('makes create, update and delete of a section need the view of the same section', () => {
    for (const permission of PERMISSIONS.filter((item) => actionOf(item) !== 'view')) {
      expect(PERMISSION_DEPENDENCIES.get(permission)).toEqual([`${sectionOf(permission)}:view`]);
    }
  });
});

describe('validatePermissionSet', () => {
  it('accepts the empty set', () => {
    expect(validatePermissionSet([])).toEqual({ isValid: true });
  });

  it('accepts the whole matrix', () => {
    expect(validatePermissionSet(PERMISSIONS)).toEqual({ isValid: true });
  });

  it('accepts a view with an action of the same section', () => {
    expect(validatePermissionSet(['board:view', 'board:update'])).toEqual({ isValid: true });
  });

  it('names each permission whose view is missing', () => {
    const permissions: Permission[] = ['board:update', 'board:delete', 'chat:view'];

    expect(validatePermissionSet(permissions)).toEqual({
      isValid: false,
      violations: [
        { permission: 'board:update', requires: 'board:view' },
        { permission: 'board:delete', requires: 'board:view' },
      ],
    });
  });

  it('does not take the view of another section for the missing one', () => {
    expect(validatePermissionSet(['canvas:view', 'board:create'])).toEqual({
      isValid: false,
      violations: [{ permission: 'board:create', requires: 'board:view' }],
    });
  });
});

describe('permissionSetSchema', () => {
  it('rejects an unknown permission', () => {
    expect(permissionSetSchema.safeParse(['board:view', 'board:manage']).success).toBe(false);
  });

  it('rejects a duplicate', () => {
    expect(permissionSetSchema.safeParse(['board:view', 'board:view']).success).toBe(false);
  });

  it('accepts a set without duplicates', () => {
    expect(permissionSetSchema.safeParse(['board:view', 'chat:view']).success).toBe(true);
  });
});
