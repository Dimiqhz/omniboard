import * as z from 'zod';

import { displayNameSchema, emailSchema } from './current-user.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;
export const ORGANIZATION_NAME_MAX_LENGTH = 80;

export const newPasswordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const organizationNameSchema = z.string().trim().min(1).max(ORGANIZATION_NAME_MAX_LENGTH);

export const registerRequestSchema = z.strictObject({
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema,
  organizationName: organizationNameSchema,
  consentAccepted: z.literal(true),
});

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
