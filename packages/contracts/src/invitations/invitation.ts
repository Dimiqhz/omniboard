import * as z from 'zod';
import { emailSchema } from '../auth/current-user.js';
import { membershipRoleSchema } from '../membership/membership-role.js';

/** Length of 32 random bytes in unpadded base64url. */
export const INVITATION_TOKEN_LENGTH = 43;

export const invitationTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const invitationSchema = z.strictObject({
  id: z.uuid(),
  email: emailSchema,
  role: membershipRoleSchema,
  customRoleId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});

export const invitationListSchema = z.strictObject({ items: z.array(invitationSchema) });

/** Response to creating an invitation: the only time the token leaves the server. */
export const createdInvitationSchema = z.strictObject({
  invitation: invitationSchema,
  token: invitationTokenSchema,
});

export type Invitation = z.infer<typeof invitationSchema>;
export type InvitationList = z.infer<typeof invitationListSchema>;
export type CreatedInvitation = z.infer<typeof createdInvitationSchema>;
