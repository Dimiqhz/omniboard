import * as z from 'zod';

import { columnNameSchema, wipLimitSchema } from './column.js';

export const updateColumnRequestSchema = z
  .strictObject({
    name: columnNameSchema.optional(),
    wipLimit: wipLimitSchema.optional(),
    afterColumnId: z.uuid().optional(),
    beforeColumnId: z.uuid().optional(),
  })
  .refine((request) => Object.keys(request).length > 0, {
    error: 'At least one field must be provided',
  });

export type UpdateColumnRequest = z.infer<typeof updateColumnRequestSchema>;
