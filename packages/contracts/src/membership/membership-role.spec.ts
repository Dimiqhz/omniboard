import { describe, expect, it } from 'vitest';

import { MEMBERSHIP_ROLES, membershipRoleSchema } from './membership-role.js';

describe('membershipRoleSchema', () => {
  it.each(MEMBERSHIP_ROLES)('accepts %s', (role) => {
    expect(membershipRoleSchema.parse(role)).toBe(role);
  });

  it('lists exactly owner, admin, member, viewer', () => {
    expect([...MEMBERSHIP_ROLES]).toEqual(['owner', 'admin', 'member', 'viewer']);
  });

  it.each(['Owner', 'guest', '', 'ADMIN'])('rejects %j', (role) => {
    expect(membershipRoleSchema.safeParse(role).success).toBe(false);
  });

  it('rejects a non-string', () => {
    expect(membershipRoleSchema.safeParse(1).success).toBe(false);
  });
});
