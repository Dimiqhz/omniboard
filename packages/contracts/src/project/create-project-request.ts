import * as z from 'zod';

import { PROJECT_NAME_MAX_LENGTH } from './project-summary.js';

export const PROJECT_KEY_PATTERN = /^[A-Z]{2,10}$/;

export const newProjectKeySchema = z.string().regex(PROJECT_KEY_PATTERN);

/**
 * `organizationId` is the organization that gets the project; only a user belonging to exactly one
 * organization may omit it.
 */
export const createProjectRequestSchema = z.strictObject({
  name: z.string().trim().min(1).max(PROJECT_NAME_MAX_LENGTH),
  key: newProjectKeySchema,
  organizationId: z.uuid().optional(),
});

export type CreateProjectRequest = z.infer<typeof createProjectRequestSchema>;
