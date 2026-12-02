import * as z from 'zod';

import { DISPLAY_NAME_MAX_LENGTH } from '../auth/current-user.js';
import { chatCounterSchema } from './chat-seq.js';

export const CHANNEL_KINDS = ['project', 'direct'] as const;
export const CHANNEL_NAME_MAX_LENGTH = 80;
/** Maximum number of channels per project; creating more is refused. */
export const PROJECT_CHANNELS_MAX = 100;
/** Maximum number of direct channels in one list response. */
export const DIRECT_CHANNELS_MAX = 200;

export const channelKindSchema = z.enum(CHANNEL_KINDS);

export const channelNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(CHANNEL_NAME_MAX_LENGTH)
  .refine((name) => !/\p{Cc}/u.test(name), {
    error: 'The name must not contain control characters.',
  });

/**
 * A channel as seen by its member. `name` is the channel name or the other person's display name in
 * a direct channel; `unread` counts messages after the member's read position.
 */
export const channelSummarySchema = z.strictObject({
  id: z.uuid(),
  kind: channelKindSchema,
  projectId: z.uuid().nullable(),
  name: z.string().min(1).max(Math.max(CHANNEL_NAME_MAX_LENGTH, DISPLAY_NAME_MAX_LENGTH)),
  peerUserId: z.uuid().nullable(),
  lastSeq: chatCounterSchema,
  unread: chatCounterSchema,
  mentionCount: chatCounterSchema,
});

export const channelListResponseSchema = z.strictObject({
  items: z.array(channelSummarySchema).max(Math.max(PROJECT_CHANNELS_MAX, DIRECT_CHANNELS_MAX)),
});

export type ChannelKind = z.infer<typeof channelKindSchema>;
export type ChannelSummary = z.infer<typeof channelSummarySchema>;
export type ChannelListResponse = z.infer<typeof channelListResponseSchema>;
