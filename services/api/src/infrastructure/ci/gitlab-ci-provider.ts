import { PIPELINE_RUNS_MAX_COUNT, isValidCiRepository } from '@omniboard/contracts';
import { z } from 'zod';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import type {
  CiProvider,
  CiRunsSnapshot,
  ProviderRun,
} from '../../application/ci/ci-provider.port.js';
import type { Clock } from '../../application/clock.port.js';
import { CiProviderUnavailableError } from '../../domain/errors/ci-provider-unavailable.error.js';
import type { CiFetch } from './ci-fetch.token.js';
import { fetchProviderJson } from './fetch-provider-json.js';
import { providerTimestamp, providerWebUrl } from './provider-web-url.js';

const USER_AGENT = 'omniboard-api';
const RESPONSE_PIPELINES_CEILING = 100;

const listItemSchema = z.object({
  id: z.number().int().min(0),
  status: z.string(),
  ref: z.string().nullable(),
  sha: z.string().max(64),
  web_url: z.string(),
  created_at: z.string(),
});

const listSchema = z.array(listItemSchema).max(RESPONSE_PIPELINES_CEILING);

const detailSchema = z.object({
  id: z.number().int().min(0),
  started_at: z.string().nullable().optional(),
  duration: z.number().nullable().optional(),
});

type ListItem = z.infer<typeof listItemSchema>;
type Detail = z.infer<typeof detailSchema>;

const QUEUED_STATUSES = new Set([
  'created',
  'waiting_for_resource',
  'preparing',
  'pending',
  'scheduled',
  'manual',
]);
const RUNNING_STATUSES = new Set(['running']);
const CANCELED_STATUSES = new Set(['canceled', 'canceling', 'skipped']);

/** An unknown GitLab status maps to `failed`, never to a pass. */
function statusOf(status: string): ProviderRun['status'] {
  if (status === 'success') return 'success';
  if (QUEUED_STATUSES.has(status)) return 'queued';
  if (RUNNING_STATUSES.has(status)) return 'running';
  return CANCELED_STATUSES.has(status) ? 'canceled' : 'failed';
}

function toProviderRun(item: ListItem, detail: Detail | undefined, webHost: string): ProviderRun {
  const status = statusOf(item.status);
  const isFinished = status === 'success' || status === 'failed' || status === 'canceled';
  const duration = detail?.duration;
  return {
    id: String(item.id),
    status,
    durationSeconds:
      isFinished && typeof duration === 'number' && duration >= 0 ? Math.round(duration) : null,
    branch: item.ref,
    commitSha: item.sha,
    commitMessage: '',
    webUrl: providerWebUrl(item.web_url, webHost),
    startedAt: providerTimestamp(detail?.started_at ?? item.created_at),
  };
}

/**
 * Reads the latest pipelines via `GET {base}/api/v4/projects/{path}/pipelines`, plus `GET
 * …/pipelines/{id}` for each start time and duration. A failed detail request keeps the list data;
 * a failed list request is a provider failure.
 */
export class GitlabCiProvider implements CiProvider {
  private readonly webHost: string;

  /**
   * @param baseUrl `https://host[:port][/prefix]` from the configuration, without a trailing slash.
   */
  constructor(
    private readonly token: string,
    private readonly baseUrl: string,
    private readonly fetch: CiFetch,
    private readonly clock: Clock,
  ) {
    this.webHost = new URL(baseUrl).host;
  }

  async listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot> {
    if (!isValidCiRepository('gitlab', connection.repository)) {
      throw new CiProviderUnavailableError(
        'The repository of the connection is not a GitLab path.',
      );
    }
    const projectUrl = `${this.baseUrl}/api/v4/projects/${encodeURIComponent(connection.repository)}`;
    const listUrl = new URL(`${projectUrl}/pipelines`);
    listUrl.searchParams.set('per_page', String(PIPELINE_RUNS_MAX_COUNT));
    listUrl.searchParams.set('order_by', 'id');
    listUrl.searchParams.set('sort', 'desc');
    const items = (await this.get(listUrl, listSchema)).slice(0, PIPELINE_RUNS_MAX_COUNT);
    const details = await Promise.allSettled(
      items.map((item) =>
        this.get(new URL(`${projectUrl}/pipelines/${String(item.id)}`), detailSchema),
      ),
    );
    return {
      source: 'gitlab',
      fetchedAt: this.clock.now().toISOString(),
      runs: items.map((item, index) => {
        const settled = details[index];
        const detail = settled?.status === 'fulfilled' ? settled.value : undefined;
        return toProviderRun(item, detail, this.webHost);
      }),
    };
  }

  private get<Value>(url: URL, schema: z.ZodType<Value>): Promise<Value> {
    return fetchProviderJson({
      provider: 'gitlab',
      fetch: this.fetch,
      url,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${this.token}`,
        'User-Agent': USER_AGENT,
      },
      schema,
    });
  }
}
