import * as z from 'zod';

import { columnNameSchema, wipLimitSchema } from './column.js';

export const createColumnRequestSchema = z.strictObject({
  name: columnNameSchema,
  wipLimit: wipLimitSchema,
  afterColumnId: z.uuid().optional(),
});

export type CreateColumnRequest = z.infer<typeof createColumnRequestSchema>;
