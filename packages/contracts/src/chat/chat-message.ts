import * as z from 'zod';

import { chatSeqSchema } from './chat-seq.js';

export const CHAT_MESSAGE_BODY_MAX_LENGTH = 4000;
export const CHAT_MESSAGE_CARD_IDS_MAX = 10;
export const CHAT_MESSAGE_MENTIONS_MAX = 20;

const NUL = '\u0000';

/**
 * Must not be blank or contain U+0000, which PostgreSQL cannot store in text; the text is kept as
 * written.
 */
export const chatMessageBodySchema = z
  .string()
  .max(CHAT_MESSAGE_BODY_MAX_LENGTH)
  .refine((body) => body.trim().length > 0, { error: 'The message must not be blank.' })
  .refine((body) => !body.includes(NUL), { error: 'The message must not contain U+0000.' });

export const chatMentionsSchema = z.array(z.uuid()).max(CHAT_MESSAGE_MENTIONS_MAX);
export const chatCardIdsSchema = z.array(z.uuid()).max(CHAT_MESSAGE_CARD_IDS_MAX);

export const chatMessageSchema = z.strictObject({
  id: z.uuid(),
  channelId: z.uuid(),
  seq: chatSeqSchema,
  authorId: z.uuid(),
  clientMessageId: z.uuid(),
  body: chatMessageBodySchema,
  mentions: chatMentionsSchema,
  cardIds: chatCardIdsSchema,
  createdAt: z.iso.datetime(),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;
