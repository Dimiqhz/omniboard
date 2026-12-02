import * as z from 'zod';

import { currentUserSchema } from './current-user.js';

export const ACCESS_TOKEN_MAX_LENGTH = 4096;

export const sessionResponseSchema = z.strictObject({
  accessToken: z.string().min(1).max(ACCESS_TOKEN_MAX_LENGTH),
  expiresInSeconds: z.number().int().min(1),
  user: currentUserSchema,
});

export type SessionResponse = z.infer<typeof sessionResponseSchema>;
