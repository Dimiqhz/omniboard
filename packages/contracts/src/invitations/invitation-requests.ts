import * as z from 'zod';
import { emailSchema } from '../auth/current-user.js';
import { membershipRoleSchema } from '../membership/membership-role.js';
import { invitationTokenSchema } from './invitation.js';

/**
 * Role an invitation may grant; owner can only be given by an owner to a member, never by a link.
 */
export const invitationRoleSchema = membershipRoleSchema.exclude(['owner']);

export const createInvitationRequestSchema = z.strictObject({
  email: emailSchema,
  role: invitationRoleSchema,
  customRoleId: z.uuid().nullable().optional(),
});

export const acceptInvitationRequestSchema = z.strictObject({ token: invitationTokenSchema });

export const acceptedInvitationSchema = z.strictObject({
  organizationId: z.uuid(),
  role: membershipRoleSchema,
});

export type CreateInvitationRequest = z.infer<typeof createInvitationRequestSchema>;
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationRequestSchema>;
export type AcceptedInvitation = z.infer<typeof acceptedInvitationSchema>;
