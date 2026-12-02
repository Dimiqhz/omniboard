import * as z from 'zod';

import { displayNameSchema } from '../auth/current-user.js';
import { membershipRoleSchema } from '../membership/membership-role.js';

export const PROJECT_MEMBERS_MAX = 500;

/** A member of the project's organization, used for choosing an assignee; carries no email. */
export const projectMemberSchema = z.strictObject({
  id: z.uuid(),
  displayName: displayNameSchema,
  role: membershipRoleSchema,
});

export const projectMembersResponseSchema = z.strictObject({
  items: z.array(projectMemberSchema).max(PROJECT_MEMBERS_MAX),
});

export type ProjectMember = z.infer<typeof projectMemberSchema>;
export type ProjectMembersResponse = z.infer<typeof projectMembersResponseSchema>;
