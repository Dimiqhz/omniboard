import * as z from 'zod';
import { membershipRoleSchema } from '../membership/membership-role.js';

/**
 * `role` is the system role; `customRoleId` is an organization role added on top of `member` or
 * `viewer` (`null` clears it). Changing `role` alone drops the custom role.
 */
export const updateMemberRequestSchema = z
  .strictObject({
    role: membershipRoleSchema.optional(),
    customRoleId: z.uuid().nullable().optional(),
  })
  .refine((body) => body.role !== undefined || body.customRoleId !== undefined, {
    error: 'Nothing to change',
  });

export type UpdateMemberRequest = z.infer<typeof updateMemberRequestSchema>;
