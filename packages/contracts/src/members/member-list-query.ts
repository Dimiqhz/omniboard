import * as z from 'zod';
import { membershipRoleSchema } from '../membership/membership-role.js';

export const MEMBER_LIST_DEFAULT_LIMIT = 25;
export const MEMBER_LIST_MAX_LIMIT = 100;
export const MEMBER_LIST_MAX_PAGE = 10_000;
export const MEMBER_SEARCH_MAX_LENGTH = 100;

export const MEMBER_SORT_FIELDS = ['name', 'email', 'role', 'joinedAt'] as const;
export const SORT_ORDERS = ['asc', 'desc'] as const;

export const memberListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(MEMBER_LIST_MAX_PAGE).default(1),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MEMBER_LIST_MAX_LIMIT)
    .default(MEMBER_LIST_DEFAULT_LIMIT),
  sort: z.enum(MEMBER_SORT_FIELDS).default('name'),
  order: z.enum(SORT_ORDERS).default('asc'),
  role: membershipRoleSchema.optional(),
  q: z.string().trim().min(1).max(MEMBER_SEARCH_MAX_LENGTH).optional(),
});

export type MemberListQuery = z.infer<typeof memberListQuerySchema>;
export type MemberSortField = (typeof MEMBER_SORT_FIELDS)[number];
export type SortOrder = (typeof SORT_ORDERS)[number];
