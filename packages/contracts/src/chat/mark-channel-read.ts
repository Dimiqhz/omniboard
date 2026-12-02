import * as z from 'zod';

import { chatCounterSchema, chatSeqSchema } from './chat-seq.js';

export const markChannelReadRequestSchema = z.strictObject({ seq: chatSeqSchema });

/** Read position after the request; it only moves forward, so it may be ahead of `seq`. */
export const markChannelReadResponseSchema = z.strictObject({
  channelId: z.uuid(),
  lastReadSeq: chatCounterSchema,
});

export type MarkChannelReadRequest = z.infer<typeof markChannelReadRequestSchema>;
export type MarkChannelReadResponse = z.infer<typeof markChannelReadResponseSchema>;
