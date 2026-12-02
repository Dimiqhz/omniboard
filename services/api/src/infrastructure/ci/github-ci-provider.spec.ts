import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import { FixedClock } from '../../application/testing/fixed-clock.fake.js';
import { jsonResponse, RecordingFetch } from '../../application/testing/recording-fetch.fake.js';
import { CiProviderUnavailableError } from '../../domain/errors/ci-provider-unavailable.error.js';
import { GithubCiProvider } from './github-ci-provider.js';

const TOKEN = 'ghp_test_token_value_0123456789';
const fixture: unknown = JSON.parse(
  readFileSync(new URL('./fixtures/github-actions-runs.json', import.meta.url), 'utf8'),
);

const connection: CiConnectionRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  projectKey: 'OMNI',
  provider: 'github',
  repository: 'acme/app',
  createdAt: new Date('2026-11-26T09:00:00.000Z'),
};

function providerAnswering(respond: () => Response | Error) {
  const recording = new RecordingFetch(respond);
  return { recording, provider: new GithubCiProvider(TOKEN, recording.fetch, new FixedClock()) };
}

describe('GithubCiProvider', () => {
  it('maps the recorded runs to the shared shape', async () => {
    const { provider } = providerAnswering(() => jsonResponse(fixture));

    const snapshot = await provider.listRuns(connection);

    expect(snapshot.source).toBe('github');
    expect(snapshot.fetchedAt).toBe('2026-11-26T09:00:00.000Z');
    expect(snapshot.runs.map((run) => [run.id, run.status, run.durationSeconds])).toEqual([
      ['9000005', 'running', null],
      ['9000004', 'queued', null],
      ['9000003', 'success', 205],
      ['9000002', 'failed', 100],
      ['9000001', 'canceled', 30],
    ]);
    expect(snapshot.runs[0]).toEqual({
      id: '9000005',
      status: 'running',
      durationSeconds: null,
      branch: 'feature/omni-142-login',
      commitSha: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
      commitMessage: 'OMNI-142: добавить вход по SSO\n\nПодробности в карточке.',
      webUrl: 'https://github.com/acme/app/actions/runs/9000005',
      startedAt: '2026-12-01T09:50:00.000Z',
    });
  });

  it('drops fields the shape does not name: no author, email or repository data leaks out', async () => {
    const { provider } = providerAnswering(() => jsonResponse(fixture));

    const serialized = JSON.stringify(await provider.listRuns(connection));

    expect(serialized).not.toContain('dev@example.com');
    expect(serialized).not.toContain('dev-user');
    expect(serialized).not.toContain('node_id');
  });

  it('keeps a web address only when it is https on github.com, otherwise null', async () => {
    const { provider } = providerAnswering(() => jsonResponse(fixture));

    const { runs } = await provider.listRuns(connection);

    expect(runs[4]?.webUrl).toBeNull();
    expect(runs.slice(0, 4).every((run) => run.webUrl?.startsWith('https://github.com/'))).toBe(
      true,
    );
  });

  it('falls back to the run title when the commit is absent', async () => {
    const { provider } = providerAnswering(() => jsonResponse(fixture));

    const { runs } = await provider.listRuns(connection);

    expect(runs[4]?.commitMessage).toBe('WIP: spike');
  });

  it('asks api.github.com for this repository with the token only in Authorization', async () => {
    const { provider, recording } = providerAnswering(() => jsonResponse(fixture));

    await provider.listRuns(connection);

    const [request] = recording.requests;
    expect(request?.url.href).toBe(
      'https://api.github.com/repos/acme/app/actions/runs?per_page=20',
    );
    expect(request?.url.href).not.toContain(TOKEN);
    expect(recording.header(0, 'authorization')).toBe(`Bearer ${TOKEN}`);
    expect(request?.init?.redirect).toBe('error');
    expect(request?.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each(['acme/..', 'acme/app/extra', '../app', 'acme/a b', 'https://evil.example/x'])(
    'refuses the repository %j before any request',
    async (repository) => {
      const { provider, recording } = providerAnswering(() => jsonResponse(fixture));

      await expect(provider.listRuns({ ...connection, repository })).rejects.toBeInstanceOf(
        CiProviderUnavailableError,
      );
      expect(recording.requests).toEqual([]);
    },
  );

  it('keeps at most 20 runs even when the provider returns more', async () => {
    const run = (fixture as { workflow_runs: unknown[] }).workflow_runs[0];
    const { provider } = providerAnswering(() =>
      jsonResponse({ workflow_runs: Array.from({ length: 30 }, () => run) }),
    );

    expect((await provider.listRuns(connection)).runs).toHaveLength(20);
  });

  it('maps an unknown conclusion to failed, never to success', async () => {
    const { provider } = providerAnswering(() =>
      jsonResponse({
        workflow_runs: [
          {
            ...(fixture as { workflow_runs: object[] }).workflow_runs[2],
            conclusion: 'brand_new_outcome',
          },
        ],
      }),
    );

    expect((await provider.listRuns(connection)).runs[0]?.status).toBe('failed');
  });
});

describe('GithubCiProvider failures', () => {
  const secretBody = `{"message":"Bad credentials for ${TOKEN}"}`;

  it.each([
    ['a 401', () => new Response(secretBody, { status: 401 })],
    ['a 500', () => new Response(secretBody, { status: 500 })],
    ['a redirect refused by fetch', () => new TypeError('redirect mode is set to error')],
    ['a network failure', () => new TypeError('fetch failed')],
    ['a timeout', () => new DOMException('The operation timed out', 'TimeoutError')],
    ['a body that is not JSON', () => new Response('<html>nope</html>', { status: 200 })],
    ['a body of the wrong shape', () => jsonResponse({ workflow_runs: 'x' })],
    ['a run without an id', () => jsonResponse({ workflow_runs: [{ status: 'queued' }] })],
  ])(
    'turns %s into one CiProviderUnavailableError without text or token',
    async (_label, respond) => {
      const { provider } = providerAnswering(respond);

      const error = await provider.listRuns(connection).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(CiProviderUnavailableError);
      const text =
        JSON.stringify(error) + (error as Error).message + ((error as Error).stack ?? '');
      expect(text).not.toContain(TOKEN);
      expect(text).not.toContain('Bad credentials');
    },
  );

  it('refuses a body over 1 MiB by its declared length and by what it actually sends', async () => {
    const huge = 'x'.repeat(1_048_577);
    const declared = providerAnswering(
      () => new Response('{}', { status: 200, headers: { 'content-length': String(huge.length) } }),
    );
    const streamed = providerAnswering(() => new Response(huge, { status: 200 }));

    await expect(declared.provider.listRuns(connection)).rejects.toBeInstanceOf(
      CiProviderUnavailableError,
    );
    await expect(streamed.provider.listRuns(connection)).rejects.toBeInstanceOf(
      CiProviderUnavailableError,
    );
  });
});
