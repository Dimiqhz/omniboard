import { beforeEach, describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { FakeCiProvider } from '../testing/fake-ci-provider.fake.js';
import { InMemoryCardKeyLookup } from '../testing/in-memory-card-key-lookup.fake.js';
import { InMemoryCiConnectionRepository } from '../testing/in-memory-ci-connection-repository.fake.js';
import type { ProviderRun } from './ci-provider.port.js';
import { ListPipelinesHandler } from './list-pipelines.handler.js';
import { ListPipelinesQuery } from './list-pipelines.query.js';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const CARD_ID = '22222222-2222-4222-8222-222222222222';

function providerRun(overrides: Partial<ProviderRun>): ProviderRun {
  return {
    id: '1',
    status: 'success',
    durationSeconds: 60,
    branch: 'main',
    commitSha: 'abc',
    commitMessage: 'chore: bump',
    webUrl: null,
    startedAt: null,
    ...overrides,
  };
}

describe('ListPipelinesHandler', () => {
  let connections: InMemoryCiConnectionRepository;
  let provider: FakeCiProvider;
  let lookup: InMemoryCardKeyLookup;
  let handler: ListPipelinesHandler;

  beforeEach(async () => {
    connections = new InMemoryCiConnectionRepository();
    connections.projectKeys.set(PROJECT_ID, 'OMNI');
    await connections.upsert({
      newId: '33333333-3333-4333-8333-333333333333',
      projectId: PROJECT_ID,
      provider: 'github',
      repository: 'acme/app',
    });
    provider = new FakeCiProvider();
    lookup = new InMemoryCardKeyLookup();
    handler = new ListPipelinesHandler(connections, provider, lookup);
  });

  it('answers 404 for a project without a connection and does not call the provider', async () => {
    const query = new ListPipelinesQuery('99999999-9999-4999-8999-999999999999');
    await expect(handler.execute(query)).rejects.toBeInstanceOf(NotFoundError);
    expect(provider.asked).toEqual([]);
  });

  it('links a run to the cards whose keys are in its branch or message', async () => {
    lookup.cardsByProject.set(PROJECT_ID, [
      { id: CARD_ID, number: 142, title: 'Починить вход' },
      { id: '44444444-4444-4444-8444-444444444444', number: 7, title: 'Другая' },
    ]);
    provider.snapshot = {
      source: 'github',
      fetchedAt: '2026-12-01T10:00:00.000Z',
      runs: [
        providerRun({ id: '1', branch: 'feature/omni-142-login', commitMessage: 'fix' }),
        providerRun({ id: '2', branch: 'main', commitMessage: 'OMNI-7: tidy' }),
        providerRun({ id: '3', branch: 'main', commitMessage: 'no key here' }),
      ],
    };

    const response = await handler.execute(new ListPipelinesQuery(PROJECT_ID));

    expect(response.source).toBe('github');
    expect(response.fetchedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(response.runs.map((run) => run.cardKeys)).toEqual([['OMNI-142'], ['OMNI-7'], []]);
    expect(response.runs[0]?.cards).toEqual([{ id: CARD_ID, title: 'Починить вход' }]);
    expect(response.runs[2]?.cards).toEqual([]);
  });

  it('keeps a key whose card does not exist in cardKeys and leaves cards empty', async () => {
    provider.snapshot = {
      source: 'demo',
      fetchedAt: '2026-12-01T10:00:00.000Z',
      runs: [providerRun({ commitMessage: 'OMNI-999 wip' })],
    };

    const response = await handler.execute(new ListPipelinesQuery(PROJECT_ID));

    expect(response.runs[0]?.cardKeys).toEqual(['OMNI-999']);
    expect(response.runs[0]?.cards).toEqual([]);
  });

  it('looks the cards up once for all runs, by distinct numbers, in the project of the query', async () => {
    provider.snapshot = {
      source: 'demo',
      fetchedAt: '2026-12-01T10:00:00.000Z',
      runs: [
        providerRun({ id: '1', commitMessage: 'OMNI-3 OMNI-4' }),
        providerRun({ id: '2', commitMessage: 'OMNI-4 OMNI-3' }),
      ],
    };

    await handler.execute(new ListPipelinesQuery(PROJECT_ID));

    expect(lookup.requests).toEqual([{ projectId: PROJECT_ID, numbers: [3, 4] }]);
  });

  it('does not query cards when no run names a key', async () => {
    provider.snapshot = {
      source: 'demo',
      fetchedAt: '2026-12-01T10:00:00.000Z',
      runs: [providerRun({})],
    };

    await handler.execute(new ListPipelinesQuery(PROJECT_ID));

    expect(lookup.requests).toEqual([]);
  });
});
