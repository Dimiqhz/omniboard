import * as z from 'zod';
import { memberSchema } from './member.js';

export const memberPageSchema = z.strictObject({
  items: z.array(memberSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
});

export type MemberPage = z.infer<typeof memberPageSchema>;
