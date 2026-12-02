import * as z from 'zod';

import { channelNameSchema } from './channel.js';

export const createChannelRequestSchema = z.strictObject({ name: channelNameSchema });

export type CreateChannelRequest = z.infer<typeof createChannelRequestSchema>;
