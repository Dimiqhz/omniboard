import * as z from 'zod';

import { chatCardIdsSchema, chatMentionsSchema, chatMessageBodySchema } from './chat-message.js';

/**
 * Payload for posting a message (the channel comes from the address). Resending with the same
 * `clientMessageId` returns the stored message; mentions and cards are id lists, never parsed from
 * the text.
 */
export const sendChatMessageRequestSchema = z.strictObject({
  clientMessageId: z.uuid(),
  body: chatMessageBodySchema,
  mentions: chatMentionsSchema.default([]),
  cardIds: chatCardIdsSchema.default([]),
});

export type SendChatMessageRequest = z.infer<typeof sendChatMessageRequestSchema>;
