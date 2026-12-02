import * as z from 'zod';

import { boardNameSchema } from './board.js';

export const updateBoardRequestSchema = z.strictObject({
  name: boardNameSchema,
});

export type UpdateBoardRequest = z.infer<typeof updateBoardRequestSchema>;
