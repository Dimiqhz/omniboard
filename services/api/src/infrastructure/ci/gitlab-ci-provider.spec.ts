import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import { FixedClock } from '../../application/testing/fixed-clock.fake.js';
import { jsonResponse, RecordingFetch } from '../../application/testing/recording-fetch.fake.js';
import { CiProviderUnavailableError } from '../../domain/errors/ci-provider-unavailable.error.js';
import { GitlabCiProvider } from './gitlab-ci-provider.js';

const TOKEN = 'glpat-test-token-value-0123';
const BASE_URL = 'https://gitlab.example.com';

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
}

const connection: CiConnectionRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  projectKey: 'OMNI',
  provider: 'gitlab',
  repository: 'acme/platform/api',
  createdAt: new Date('2026-11-26T09:00:00.000Z'),
};

/** Fake responses: the list and details of 5004, 5003 and 5002; the details of 5001 return 404. */
function gitlabFetch(overrides: Record<string, () => Response | Error> = {}) {
  return new RecordingFetch((url) => {
    const override = overrides[url.pathname];
    if (override !== undefined) return override();
    if (url.pathname.endsWith('/pipelines')) return jsonResponse(fixture('gitlab-pipelines'));
    const id = url.pathname.split('/').at(-1) ?? '';
    return id === '5001'
      ? new Response('{"message":"404 Not Found"}', { status: 404 })
      : jsonResponse(fixture(`gitlab-pipeline-${id}`));
  });
}

function providerOver(recording: RecordingFetch): GitlabCiProvider {
  return new GitlabCiProvider(TOKEN, BASE_URL, recording.fetch, new FixedClock());
}

describe('GitlabCiProvider', () => {
  it('combines the recorded list with the pipeline details', async () => {
    const snapshot = await providerOver(gitlabFetch()).listRuns(connection);

    expect(snapshot.source).toBe('gitlab');
    expect(
      snapshot.runs.map((run) => [run.id, run.status, run.durationSeconds, run.startedAt]),
    ).toEqual([
      ['5004', 'running', null, '2026-12-01T09:01:00.000Z'],
      ['5003', 'success', 212, '2026-12-01T09:01:00.000Z'],
      ['5002', 'failed', 95, '2026-12-01T09:01:30.000Z'],
      ['5001', 'queued', null, '2026-12-01T09:00:00.000Z'],
    ]);
    expect(snapshot.runs[0]).toMatchObject({
      branch: 'feature/OMNI-142-login',
      commitSha: 'f1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
      commitMessage: '',
      webUrl: 'https://gitlab.example.com/acme/platform/api/-/pipelines/5004',
    });
  });

  it('keeps a web address only when it is https on the configured GitLab host', async () => {
    const { runs } = await providerOver(gitlabFetch()).listRuns(connection);

    expect(runs.map((run) => run.webUrl === null)).toEqual([false, false, false, true]);
  });

  it('drops fields the shape does not name', async () => {
    const serialized = JSON.stringify(await providerOver(gitlabFetch()).listRuns(connection));

    expect(serialized).not.toContain('avatar');
    expect(serialized).not.toContain('dev-user');
  });

  it('encodes the project path as one segment and sends the token only as Authorization', async () => {
    const recording = gitlabFetch();

    await providerOver(recording).listRuns(connection);

    expect(recording.requests[0]?.url.href).toBe(
      'https://gitlab.example.com/api/v4/projects/acme%2Fplatform%2Fapi/pipelines?per_page=20&order_by=id&sort=desc',
    );
    expect(recording.requests[1]?.url.href).toBe(
      'https://gitlab.example.com/api/v4/projects/acme%2Fplatform%2Fapi/pipelines/5004',
    );
    expect(recording.requests.every((request) => request.url.host === 'gitlab.example.com')).toBe(
      true,
    );
    expect(recording.requests.some((request) => request.url.href.includes(TOKEN))).toBe(false);
    expect(recording.header(0, 'authorization')).toBe(`Bearer ${TOKEN}`);
    expect(recording.requests.every((request) => request.init?.redirect === 'error')).toBe(true);
  });

  it('honours a path prefix of the configured address', async () => {
    const recording = gitlabFetch();
    const provider = new GitlabCiProvider(
      TOKEN,
      'https://example.com/gitlab',
      recording.fetch,
      new FixedClock(),
    );

    await provider.listRuns(connection).catch(() => undefined);

    expect(
      recording.requests[0]?.url.href.startsWith('https://example.com/gitlab/api/v4/projects/'),
    ).toBe(true);
  });

  it.each(['acme', 'acme/..', 'a/b/c/d/e/f/g', 'acme/app?x=1', 'acme/a b'])(
    'refuses the repository %j before any request',
    async (repository) => {
      const recording = gitlabFetch();

      await expect(
        providerOver(recording).listRuns({ ...connection, repository }),
      ).rejects.toBeInstanceOf(CiProviderUnavailableError);
      expect(recording.requests).toEqual([]);
    },
  );

  it('fails when the list itself fails, without the provider text', async () => {
    const recording = gitlabFetch({
      '/api/v4/projects/acme%2Fplatform%2Fapi/pipelines': () =>
        new Response(`{"message":"401 Unauthorized ${TOKEN}"}`, { status: 401 }),
    });

    const error = await providerOver(recording)
      .listRuns(connection)
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(CiProviderUnavailableError);
    expect((error as Error).message).not.toContain('401 Unauthorized');
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it('survives a detail with the wrong shape by keeping the list data', async () => {
    const recording = gitlabFetch({
      '/api/v4/projects/acme%2Fplatform%2Fapi/pipelines/5003': () => jsonResponse({ id: 'x' }),
    });

    const { runs } = await providerOver(recording).listRuns(connection);

    expect(runs[1]).toMatchObject({ id: '5003', status: 'success', durationSeconds: null });
  });

  it('maps an unknown status to failed, never to success', async () => {
    const recording = gitlabFetch({
      '/api/v4/projects/acme%2Fplatform%2Fapi/pipelines': () =>
        jsonResponse([{ ...(fixture('gitlab-pipelines') as object[])[0], status: 'brand_new' }]),
    });

    expect((await providerOver(recording).listRuns(connection)).runs[0]?.status).toBe('failed');
  });
});
