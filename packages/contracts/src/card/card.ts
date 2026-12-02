import * as z from 'zod';

import { rankSchema } from '../column/column.js';

export const CARD_TITLE_MAX_LENGTH = 200;
export const CARD_DESCRIPTION_MAX_LENGTH = 10_000;
export const CARD_LABELS_MAX_COUNT = 10;
export const CARD_LABEL_MAX_LENGTH = 32;
export const CARD_KEY_MAX_LENGTH = 80;

export const cardTitleSchema = z.string().trim().min(1).max(CARD_TITLE_MAX_LENGTH);

export const cardDescriptionSchema = z.string().max(CARD_DESCRIPTION_MAX_LENGTH);

export const cardLabelSchema = z
  .string()
  .trim()
  .min(1)
  .max(CARD_LABEL_MAX_LENGTH)
  .refine((label) => !label.includes('\u0000'), { error: 'A label must not contain U+0000' });

export const cardLabelsSchema = z
  .array(cardLabelSchema)
  .max(CARD_LABELS_MAX_COUNT)
  .refine((labels) => new Set(labels).size === labels.length, {
    error: 'Labels must not repeat',
  });

export const cardAssigneeIdSchema = z.uuid().nullable();

/** Per-project sequence number starting at 1, in creation order and never reused. */
export const cardNumberSchema = z.number().int().min(1);

/** Project key and number, e.g. `OMNI-142`. */
export const cardKeySchema = z.string().min(3).max(CARD_KEY_MAX_LENGTH);

export const cardVersionSchema = z.number().int().min(1);

export const cardSchema = z.strictObject({
  id: z.uuid(),
  boardId: z.uuid(),
  columnId: z.uuid(),
  title: cardTitleSchema,
  description: cardDescriptionSchema,
  rank: rankSchema,
  number: cardNumberSchema,
  key: cardKeySchema,
  assigneeId: cardAssigneeIdSchema,
  labels: cardLabelsSchema,
  version: cardVersionSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Card = z.infer<typeof cardSchema>;
