import * as z from 'zod';

import { chatSeqSchema } from './chat-seq.js';

export const CHAT_HISTORY_DEFAULT_LIMIT = 50;
export const CHAT_HISTORY_MAX_LIMIT = 50;

const querySeqSchema = z.coerce.number().pipe(chatSeqSchema);

/**
 * A history page: newest messages by default, older than `before`, or newer than `after`. Passing
 * both is invalid.
 */
export const chatHistoryQuerySchema = z
  .strictObject({
    before: querySeqSchema.optional(),
    after: querySeqSchema.optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(CHAT_HISTORY_MAX_LIMIT)
      .default(CHAT_HISTORY_DEFAULT_LIMIT),
  })
  .refine((query) => query.before === undefined || query.after === undefined, {
    error: 'Pass either before or after.',
  });

export type ChatHistoryQuery = z.infer<typeof chatHistoryQuerySchema>;
