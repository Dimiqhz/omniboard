import * as z from 'zod';

import { emailSchema } from './current-user.js';
import { PASSWORD_MAX_LENGTH } from './register-request.js';

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;
