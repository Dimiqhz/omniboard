import * as z from 'zod';

import { chatMessageSchema } from './chat-message.js';
import { CHAT_HISTORY_MAX_LIMIT } from './chat-history-query.js';

/**
 * Messages in ascending `seq` order; `hasMore` tells whether more exist in the requested direction.
 */
export const chatMessagesPageSchema = z.strictObject({
  items: z.array(chatMessageSchema).max(CHAT_HISTORY_MAX_LIMIT),
  hasMore: z.boolean(),
});

export type ChatMessagesPage = z.infer<typeof chatMessagesPageSchema>;
