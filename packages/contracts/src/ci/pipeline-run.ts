import * as z from 'zod';

export const PIPELINE_STATUSES = ['queued', 'running', 'success', 'failed', 'canceled'] as const;
export const pipelineStatusSchema = z.enum(PIPELINE_STATUSES);

export const PIPELINE_COMMIT_MESSAGE_MAX_LENGTH = 200;
export const PIPELINE_RUNS_MAX_COUNT = 20;
/**
 * Maximum number of card keys read from one run's branch and commit message; extra keys are
 * dropped.
 */
export const PIPELINE_CARD_KEYS_MAX_COUNT = 20;

export const pipelineRunCardSchema = z.strictObject({
  id: z.uuid(),
  title: z.string(),
});

/** One CI pipeline run, in the same shape for GitHub, GitLab and the demo source. */
export const pipelineRunSchema = z.strictObject({
  id: z.string().min(1).max(64),
  status: pipelineStatusSchema,
  /** Duration in seconds; `null` while the run is unfinished or the provider does not report it. */
  durationSeconds: z.number().int().min(0).nullable(),
  branch: z.string().max(255).nullable(),
  commitSha: z.string().max(64).nullable(),
  commitMessage: z.string().max(PIPELINE_COMMIT_MESSAGE_MAX_LENGTH),
  /** An `https` URL on the provider's own host, otherwise `null`. */
  webUrl: z.string().max(2048).nullable(),
  startedAt: z.iso.datetime().nullable(),
  /** Card keys such as `OMNI-142` found in the branch or commit message. */
  cardKeys: z.array(z.string()).max(PIPELINE_CARD_KEYS_MAX_COUNT),
  /** Cards of the project named by those keys; keys without a card appear only in `cardKeys`. */
  cards: z.array(pipelineRunCardSchema).max(PIPELINE_CARD_KEYS_MAX_COUNT),
});

export type PipelineStatus = z.infer<typeof pipelineStatusSchema>;
export type PipelineRunCard = z.infer<typeof pipelineRunCardSchema>;
export type PipelineRun = z.infer<typeof pipelineRunSchema>;
