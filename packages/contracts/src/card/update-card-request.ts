import { z } from 'zod';

import { cardDescriptionSchema, cardTitleSchema, cardVersionSchema } from './card.js';

export const updateCardRequestSchema = z
  .strictObject({
    title: cardTitleSchema.optional(),
    description: cardDescriptionSchema.optional(),
    expectedVersion: cardVersionSchema,
  })
  .refine((request) => request.title !== undefined || request.description !== undefined, {
    error: 'At least one of title or description must be provided',
  });

export type UpdateCardRequest = z.infer<typeof updateCardRequestSchema>;
