import { describe, expect, it } from 'vitest';

import {
  PERMISSION_ACTIONS,
  PERMISSION_SECTIONS,
  PERMISSIONS,
  actionOf,
  permissionSchema,
  sectionOf,
} from './permission.js';

describe('PERMISSIONS', () => {
  it('is the matrix of every section and every action, once', () => {
    const matrix = PERMISSION_SECTIONS.flatMap((section) =>
      PERMISSION_ACTIONS.map((action) => `${section}:${action}`),
    );

    expect([...PERMISSIONS].sort()).toEqual(matrix.sort());
    expect(PERMISSIONS).toHaveLength(28);
  });

  it('splits a permission into its section and action', () => {
    expect(sectionOf('billing:update')).toBe('billing');
    expect(actionOf('billing:update')).toBe('update');
  });

  it.each(['board:read', 'board:manage', 'card:write', 'board:', ':view', 'users:VIEW', ''])(
    'rejects %j, which is not in the matrix',
    (value) => {
      expect(permissionSchema.safeParse(value).success).toBe(false);
    },
  );
});
