import * as z from 'zod';

export const MEMBERSHIP_ROLES = ['owner', 'admin', 'member', 'viewer'] as const;

export const membershipRoleSchema = z.enum(MEMBERSHIP_ROLES);

export type MembershipRole = z.infer<typeof membershipRoleSchema>;
