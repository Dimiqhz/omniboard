import { z } from 'zod';

import { cardDescriptionSchema, cardTitleSchema } from './card.js';

export const createCardRequestSchema = z.strictObject({
  columnId: z.uuid(),
  title: cardTitleSchema,
  description: cardDescriptionSchema,
  afterCardId: z.uuid().optional(),
  beforeCardId: z.uuid().optional(),
});

export type CreateCardRequest = z.infer<typeof createCardRequestSchema>;
