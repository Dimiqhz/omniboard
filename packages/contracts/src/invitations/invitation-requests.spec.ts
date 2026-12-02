import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  acceptInvitationRequestSchema,
  createInvitationRequestSchema,
} from './invitation-requests.js';
import { INVITATION_TOKEN_LENGTH } from './invitation.js';

describe('createInvitationRequestSchema', () => {
  it('lower-cases the email', () => {
    const parsed = createInvitationRequestSchema.parse({
      email: ' Anna@Example.COM ',
      role: 'member',
    });

    expect(parsed.email).toBe('anna@example.com');
  });

  it('refuses to invite an owner', () => {
    expect(
      createInvitationRequestSchema.safeParse({ email: 'a@example.com', role: 'owner' }).success,
    ).toBe(false);
  });

  it.each([
    { email: 'not-an-email', role: 'member' },
    { email: 'a@example.com' },
    { email: 'a@example.com', role: 'member', customRoleId: 'x' },
  ])('rejects %j', (body) => {
    expect(createInvitationRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('acceptInvitationRequestSchema', () => {
  it('accepts the base64url form of 32 bytes', () => {
    const token = randomBytes(32).toString('base64url');

    expect(token).toHaveLength(INVITATION_TOKEN_LENGTH);
    expect(acceptInvitationRequestSchema.safeParse({ token }).success).toBe(true);
  });

  it.each(['', 'short', 'a'.repeat(44), `${'a'.repeat(42)}=`, `${'a'.repeat(42)} `])(
    'rejects the token %j',
    (token) => {
      expect(acceptInvitationRequestSchema.safeParse({ token }).success).toBe(false);
    },
  );
});
