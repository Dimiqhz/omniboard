import * as z from 'zod';

export const CARD_HISTORY_DEFAULT_LIMIT = 50;
export const CARD_HISTORY_MAX_LIMIT = 100;
export const CARD_HISTORY_CURSOR_MAX_LENGTH = 512;

export const cardHistoryCursorSchema = z.string().min(1).max(CARD_HISTORY_CURSOR_MAX_LENGTH);

export const cardHistoryQuerySchema = z.strictObject({
  cursor: cardHistoryCursorSchema.optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(CARD_HISTORY_MAX_LIMIT)
    .default(CARD_HISTORY_DEFAULT_LIMIT),
});

export type CardHistoryQuery = z.infer<typeof cardHistoryQuerySchema>;
