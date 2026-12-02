import * as z from 'zod';

export const openDirectChannelRequestSchema = z.strictObject({ userId: z.uuid() });

export type OpenDirectChannelRequest = z.infer<typeof openDirectChannelRequestSchema>;
