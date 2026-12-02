import * as z from 'zod';
import { ciProviderSchema, isValidCiRepository } from './ci-repository.js';

/**
 * Body of `PUT /projects/:projectId/ci-connection`: which repository feeds the project's pipelines.
 */
export const putCiConnectionRequestSchema = z
  .strictObject({
    provider: ciProviderSchema,
    repository: z.string(),
  })
  .refine(({ provider, repository }) => isValidCiRepository(provider, repository), {
    error: 'repository does not match the provider path format',
    path: ['repository'],
  });

export const ciConnectionSchema = z.strictObject({
  id: z.uuid(),
  projectId: z.uuid(),
  provider: ciProviderSchema,
  repository: z.string(),
  createdAt: z.iso.datetime(),
});

export type PutCiConnectionRequest = z.infer<typeof putCiConnectionRequestSchema>;
export type CiConnection = z.infer<typeof ciConnectionSchema>;
