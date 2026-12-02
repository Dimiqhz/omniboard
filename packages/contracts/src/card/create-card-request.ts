import * as z from 'zod';

import {
  cardAssigneeIdSchema,
  cardDescriptionSchema,
  cardLabelsSchema,
  cardTitleSchema,
} from './card.js';

export const createCardRequestSchema = z.strictObject({
  columnId: z.uuid(),
  title: cardTitleSchema,
  description: cardDescriptionSchema,
  assigneeId: cardAssigneeIdSchema.optional(),
  labels: cardLabelsSchema.optional(),
  afterCardId: z.uuid().optional(),
  beforeCardId: z.uuid().optional(),
});

export type CreateCardRequest = z.infer<typeof createCardRequestSchema>;
