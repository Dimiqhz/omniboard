import { z } from 'zod';

import { rankSchema } from '../column/column.js';

export const CARD_TITLE_MAX_LENGTH = 200;
export const CARD_DESCRIPTION_MAX_LENGTH = 10_000;

export const cardTitleSchema = z.string().trim().min(1).max(CARD_TITLE_MAX_LENGTH);

export const cardDescriptionSchema = z.string().max(CARD_DESCRIPTION_MAX_LENGTH);

export const cardVersionSchema = z.number().int().min(1);

export const cardSchema = z.strictObject({
  id: z.uuid(),
  boardId: z.uuid(),
  columnId: z.uuid(),
  title: cardTitleSchema,
  description: cardDescriptionSchema,
  rank: rankSchema,
  version: cardVersionSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Card = z.infer<typeof cardSchema>;
