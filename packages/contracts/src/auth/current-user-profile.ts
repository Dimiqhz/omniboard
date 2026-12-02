import * as z from 'zod';

import { membershipRoleSchema } from '../membership/membership-role.js';
import { currentUserSchema } from './current-user.js';
import { organizationNameSchema } from './register-request.js';

/** Maximum number of memberships returned for a user. */
export const MEMBERSHIPS_MAX_COUNT = 100;

export const membershipSummarySchema = z.strictObject({
  organizationId: z.uuid(),
  organizationName: organizationNameSchema,
  role: membershipRoleSchema,
});

export type MembershipSummary = z.infer<typeof membershipSummarySchema>;

/**
 * Response of `GET /auth/me`: the identity plus the user's organizations. `currentUserSchema`
 * remains the identity alone, as carried by sessions and socket handshakes.
 */
export const currentUserProfileSchema = currentUserSchema.extend({
  memberships: z.array(membershipSummarySchema).max(MEMBERSHIPS_MAX_COUNT),
});

export type CurrentUserProfile = z.infer<typeof currentUserProfileSchema>;
