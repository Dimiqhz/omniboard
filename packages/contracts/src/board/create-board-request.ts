import * as z from 'zod';

import { boardNameSchema } from './board.js';

export const createBoardRequestSchema = z.strictObject({
  name: boardNameSchema,
});

export type CreateBoardRequest = z.infer<typeof createBoardRequestSchema>;
