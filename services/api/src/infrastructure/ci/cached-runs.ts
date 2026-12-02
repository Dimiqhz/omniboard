import { ciProviderSchema, pipelineRunSchema, pipelineSourceSchema } from '@omniboard/contracts';
import { z } from 'zod';

/**
 * Value cached under `ci:{connectionId}:runs`; it includes provider and repository so runs of a
 * connection's previous repository are never served.
 */
export const cachedRunsSchema = z.strictObject({
  provider: ciProviderSchema,
  repository: z.string(),
  source: pipelineSourceSchema,
  fetchedAt: z.iso.datetime(),
  runs: z.array(pipelineRunSchema.omit({ cardKeys: true, cards: true })).max(20),
});

export type CachedRuns = z.infer<typeof cachedRunsSchema>;
