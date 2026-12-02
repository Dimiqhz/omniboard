import * as z from 'zod';
import { PIPELINE_RUNS_MAX_COUNT, pipelineRunSchema } from './pipeline-run.js';

export const PIPELINE_SOURCES = ['github', 'gitlab', 'demo'] as const;
export const pipelineSourceSchema = z.enum(PIPELINE_SOURCES);

/**
 * Response of `GET /projects/:projectId/pipelines`: the latest runs; `source: 'demo'` when no
 * provider token is set.
 */
export const pipelinesResponseSchema = z.strictObject({
  runs: z.array(pipelineRunSchema).max(PIPELINE_RUNS_MAX_COUNT),
  source: pipelineSourceSchema,
  fetchedAt: z.iso.datetime(),
});

export type PipelineSource = z.infer<typeof pipelineSourceSchema>;
export type PipelinesResponse = z.infer<typeof pipelinesResponseSchema>;
