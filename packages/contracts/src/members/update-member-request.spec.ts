import { describe, expect, it } from 'vitest';

import { updateMemberRequestSchema } from './update-member-request.js';

const ROLE_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

describe('updateMemberRequestSchema', () => {
  it('accepts a role, a custom role, or clearing the custom role', () => {
    expect(updateMemberRequestSchema.safeParse({ role: 'admin' }).success).toBe(true);
    expect(updateMemberRequestSchema.safeParse({ customRoleId: ROLE_ID }).success).toBe(true);
    expect(updateMemberRequestSchema.safeParse({ customRoleId: null }).success).toBe(true);
  });

  it.each([{}, { role: 'root' }, { customRoleId: 'x' }, { role: 'member', extra: 1 }])(
    'rejects %j',
    (body) => {
      expect(updateMemberRequestSchema.safeParse(body).success).toBe(false);
    },
  );
});
