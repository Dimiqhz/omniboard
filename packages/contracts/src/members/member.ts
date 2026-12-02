import * as z from 'zod';
import { displayNameSchema, emailSchema } from '../auth/current-user.js';
import { membershipRoleSchema } from '../membership/membership-role.js';
import { roleNameSchema } from '../roles/role.js';

export const memberSchema = z.strictObject({
  userId: z.uuid(),
  email: emailSchema,
  displayName: displayNameSchema,
  role: membershipRoleSchema,
  customRole: z.strictObject({ id: z.uuid(), name: roleNameSchema }).nullable(),
  joinedAt: z.iso.datetime(),
});

export type Member = z.infer<typeof memberSchema>;
