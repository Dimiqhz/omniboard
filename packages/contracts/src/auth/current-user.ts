import * as z from 'zod';

export const EMAIL_MAX_LENGTH = 254;
export const DISPLAY_NAME_MAX_LENGTH = 80;

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(EMAIL_MAX_LENGTH));

export const displayNameSchema = z.string().trim().min(1).max(DISPLAY_NAME_MAX_LENGTH);

export const currentUserSchema = z.strictObject({
  id: z.uuid(),
  email: emailSchema,
  displayName: displayNameSchema,
});

export type CurrentUser = z.infer<typeof currentUserSchema>;
