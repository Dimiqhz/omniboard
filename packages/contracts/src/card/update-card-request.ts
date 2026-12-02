import * as z from 'zod';

import {
  cardAssigneeIdSchema,
  cardDescriptionSchema,
  cardLabelsSchema,
  cardTitleSchema,
  cardVersionSchema,
} from './card.js';

/**
 * Omitted fields stay unchanged; `assigneeId: null` clears the assignee and `labels: []` clears the
 * labels.
 */
export const updateCardRequestSchema = z
  .strictObject({
    title: cardTitleSchema.optional(),
    description: cardDescriptionSchema.optional(),
    assigneeId: cardAssigneeIdSchema.optional(),
    labels: cardLabelsSchema.optional(),
    expectedVersion: cardVersionSchema,
  })
  .refine(
    (request) =>
      request.title !== undefined ||
      request.description !== undefined ||
      request.assigneeId !== undefined ||
      request.labels !== undefined,
    { error: 'At least one of title, description, assigneeId or labels must be provided' },
  );

export type UpdateCardRequest = z.infer<typeof updateCardRequestSchema>;
