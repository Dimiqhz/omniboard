import { PIPELINE_RUNS_MAX_COUNT, isValidCiRepository } from '@omniboard/contracts';
import { z } from 'zod';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import type {
  CiProvider,
  CiRunsSnapshot,
  ProviderRun,
} from '../../application/ci/ci-provider.port.js';
import { clipCommitMessage } from '../../domain/ci/commit-message.js';
import { CiProviderUnavailableError } from '../../domain/errors/ci-provider-unavailable.error.js';
import type { Clock } from '../../application/clock.port.js';
import type { CiFetch } from './ci-fetch.token.js';
import { fetchProviderJson } from './fetch-provider-json.js';
import { providerTimestamp, providerWebUrl, secondsBetween } from './provider-web-url.js';

export const GITHUB_API_ORIGIN = 'https://api.github.com';
/** Host of a run's `html_url`, which differs from the API host. */
export const GITHUB_WEB_HOST = 'github.com';
const GITHUB_API_VERSION = '2022-11-28';
const USER_AGENT = 'omniboard-api';
const RESPONSE_RUNS_CEILING = 100;

const runSchema = z.object({
  id: z.number().int().min(0),
  status: z.string().nullable(),
  conclusion: z.string().nullable(),
  head_branch: z.string().nullable(),
  head_sha: z.string().max(64),
  head_commit: z.object({ message: z.string() }).nullable().optional(),
  display_title: z.string().nullable().optional(),
  html_url: z.string(),
  run_started_at: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});

const runsResponseSchema = z.object({
  workflow_runs: z.array(runSchema).max(RESPONSE_RUNS_CEILING),
});

type GithubRun = z.infer<typeof runSchema>;

const QUEUED_STATUSES = new Set(['queued', 'waiting', 'requested', 'pending']);
const SUCCESS_CONCLUSIONS = new Set(['success', 'neutral']);
const CANCELED_CONCLUSIONS = new Set(['cancelled', 'skipped', 'stale']);

/** An unknown GitHub conclusion maps to `failed`, never to a pass. */
function statusOf(run: GithubRun): ProviderRun['status'] {
  if (run.status !== 'completed') {
    return QUEUED_STATUSES.has(run.status ?? '') ? 'queued' : 'running';
  }
  const conclusion = run.conclusion ?? '';
  if (SUCCESS_CONCLUSIONS.has(conclusion)) return 'success';
  return CANCELED_CONCLUSIONS.has(conclusion) ? 'canceled' : 'failed';
}

function toProviderRun(run: GithubRun): ProviderRun {
  const status = statusOf(run);
  const startedAt = providerTimestamp(run.run_started_at ?? run.created_at);
  const isFinished = status === 'success' || status === 'failed' || status === 'canceled';
  return {
    id: String(run.id),
    status,
    durationSeconds: isFinished
      ? secondsBetween(startedAt, providerTimestamp(run.updated_at))
      : null,
    branch: run.head_branch,
    commitSha: run.head_sha,
    commitMessage: clipCommitMessage(run.head_commit?.message ?? run.display_title ?? ''),
    webUrl: providerWebUrl(run.html_url, GITHUB_WEB_HOST),
    startedAt,
  };
}

/**
 * Reads the latest GitHub Actions runs of `owner/name` via `GET
 * /repos/{owner}/{name}/actions/runs`.
 */
export class GithubCiProvider implements CiProvider {
  constructor(
    private readonly token: string,
    private readonly fetch: CiFetch,
    private readonly clock: Clock,
  ) {}

  async listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot> {
    if (!isValidCiRepository('github', connection.repository)) {
      throw new CiProviderUnavailableError(
        'The repository of the connection is not a GitHub path.',
      );
    }
    const path = connection.repository.split('/').map(encodeURIComponent).join('/');
    const url = new URL(`${GITHUB_API_ORIGIN}/repos/${path}/actions/runs`);
    url.searchParams.set('per_page', String(PIPELINE_RUNS_MAX_COUNT));
    const body = await fetchProviderJson({
      provider: 'github',
      fetch: this.fetch,
      url,
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${this.token}`,
        'User-Agent': USER_AGENT,
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
      },
      schema: runsResponseSchema,
    });
    return {
      source: 'github',
      fetchedAt: this.clock.now().toISOString(),
      runs: body.workflow_runs.slice(0, PIPELINE_RUNS_MAX_COUNT).map(toProviderRun),
    };
  }
}
