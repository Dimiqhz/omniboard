import * as z from 'zod';

export const COLUMN_NAME_MAX_LENGTH = 60;
export const WIP_LIMIT_MIN = 1;
export const WIP_LIMIT_MAX = 999;

export const RANK_MAX_LENGTH = 256;

export const columnNameSchema = z.string().trim().min(1).max(COLUMN_NAME_MAX_LENGTH);

export const wipLimitSchema = z.number().int().min(WIP_LIMIT_MIN).max(WIP_LIMIT_MAX).nullable();

export const rankSchema = z.string().min(1).max(RANK_MAX_LENGTH);

export const columnSchema = z.strictObject({
  id: z.uuid(),
  boardId: z.uuid(),
  name: columnNameSchema,
  wipLimit: wipLimitSchema,
  rank: rankSchema,
});

export type Column = z.infer<typeof columnSchema>;
