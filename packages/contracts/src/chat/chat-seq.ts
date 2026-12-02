import * as z from 'zod';

/** Position of a message in its channel: gapless from 1, defining the channel order. */
export const chatSeqSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** A counter that may be zero, such as the last `seq` of an empty channel or an unread count. */
export const chatCounterSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
