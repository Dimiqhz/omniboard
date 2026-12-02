import { describe, expect, it } from 'vitest';

import {
  createRoleRequestSchema,
  roleNameAvailableQuerySchema,
  updateRoleRequestSchema,
} from './role-requests.js';
import { ROLE_NAME_MAX_LENGTH } from './role.js';

describe('createRoleRequestSchema', () => {
  it('trims the name and keeps the permissions', () => {
    const parsed = createRoleRequestSchema.parse({
      name: '  Аналитик ',
      permissions: ['board:view'],
    });

    expect(parsed).toEqual({ name: 'Аналитик', permissions: ['board:view'] });
  });

  it.each([
    ['an empty name', { name: '   ', permissions: [] }],
    ['a name over the limit', { name: 'я'.repeat(ROLE_NAME_MAX_LENGTH + 1), permissions: [] }],
    ['a NUL in the name', { name: 'a\u0000b', permissions: [] }],
    ['a line break in the name', { name: 'a\nb', permissions: [] }],
    ['an unknown permission', { name: 'Роль', permissions: ['board:manage'] }],
    ['an extra field', { name: 'Роль', permissions: [], isSystem: true }],
    ['no permissions field', { name: 'Роль' }],
  ])('rejects %s', (_label, body) => {
    expect(createRoleRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('updateRoleRequestSchema', () => {
  it('accepts either field alone', () => {
    expect(updateRoleRequestSchema.safeParse({ name: 'Новое имя' }).success).toBe(true);
    expect(updateRoleRequestSchema.safeParse({ permissions: [] }).success).toBe(true);
  });

  it('rejects an empty body', () => {
    expect(updateRoleRequestSchema.safeParse({}).success).toBe(false);
  });
});

describe('roleNameAvailableQuerySchema', () => {
  it('requires a name', () => {
    expect(roleNameAvailableQuerySchema.safeParse({}).success).toBe(false);
    expect(roleNameAvailableQuerySchema.safeParse({ name: 'Роль' }).success).toBe(true);
  });

  it('rejects an exceptRoleId that is not a uuid', () => {
    expect(
      roleNameAvailableQuerySchema.safeParse({ name: 'Роль', exceptRoleId: '1' }).success,
    ).toBe(false);
  });
});
