import * as z from 'zod';

import { cardVersionSchema } from './card.js';

export const moveCardRequestSchema = z.strictObject({
  toColumnId: z.uuid(),
  afterCardId: z.uuid().optional(),
  beforeCardId: z.uuid().optional(),
  expectedVersion: cardVersionSchema,
});

export type MoveCardRequest = z.infer<typeof moveCardRequestSchema>;
