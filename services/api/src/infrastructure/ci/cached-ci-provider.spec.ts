import { beforeEach, describe, expect, it } from 'vitest';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import type { CiRunsSnapshot } from '../../application/ci/ci-provider.port.js';
import { FakeCiProvider } from '../../application/testing/fake-ci-provider.fake.js';
import { CI_RUNS_TTL_SECONDS, ciRunsKey } from '../redis/ci-cache-keys.js';
import { CachedCiProvider } from './cached-ci-provider.js';
import type { CiCacheClient } from './ci-cache-client.js';

const connection: CiConnectionRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  projectKey: 'OMNI',
  provider: 'github',
  repository: 'acme/app',
  createdAt: new Date('2026-11-26T09:00:00.000Z'),
};

const snapshot: CiRunsSnapshot = {
  source: 'github',
  fetchedAt: '2026-12-01T10:00:00.000Z',
  runs: [
    {
      id: '1',
      status: 'success',
      durationSeconds: 10,
      branch: 'main',
      commitSha: 'abc',
      commitMessage: 'm',
      webUrl: null,
      startedAt: '2026-12-01T09:59:00.000Z',
    },
  ],
};

class MapCache implements CiCacheClient {
  readonly values = new Map<string, string>();
  readonly expiries = new Map<string, number>();
  failing = false;

  get(key: string): Promise<string | null> {
    if (this.failing) return Promise.reject(new Error('redis://:secret@10.0.0.5 down'));
    return Promise.resolve(this.values.get(key) ?? null);
  }

  set(key: string, value: string, _mode: 'EX', seconds: number): Promise<unknown> {
    if (this.failing) return Promise.reject(new Error('down'));
    this.values.set(key, value);
    this.expiries.set(key, seconds);
    return Promise.resolve('OK');
  }

  del(key: string): Promise<number> {
    if (this.failing) return Promise.reject(new Error('down'));
    return Promise.resolve(this.values.delete(key) ? 1 : 0);
  }
}

describe('CachedCiProvider', () => {
  let cache: MapCache;
  let source: FakeCiProvider;
  let cached: CachedCiProvider;
  const key = ciRunsKey(connection.id) as string;

  beforeEach(() => {
    cache = new MapCache();
    source = new FakeCiProvider();
    source.snapshot = snapshot;
    cached = new CachedCiProvider(cache, source);
  });

  it('asks the provider once and serves the next read from the cache', async () => {
    const first = await cached.listRuns(connection);
    const second = await cached.listRuns(connection);

    expect(second).toEqual(first);
    expect(source.asked).toHaveLength(1);
  });

  it('stores under ci:{connectionId}:runs with a 60 second expiry', async () => {
    await cached.listRuns(connection);

    expect(key).toBe(`ci:${connection.id}:runs`);
    expect(cache.expiries.get(key)).toBe(CI_RUNS_TTL_SECONDS);
    expect(CI_RUNS_TTL_SECONDS).toBe(60);
  });

  it('asks the provider again after an invalidation', async () => {
    await cached.listRuns(connection);

    await cached.invalidate(connection.id);
    await cached.listRuns(connection);

    expect(source.asked).toHaveLength(2);
  });

  it('invalidates a connection id written in upper case through the same key', async () => {
    await cached.listRuns(connection);

    await cached.invalidate(connection.id.toUpperCase());

    expect(cache.values.size).toBe(0);
  });

  it.each([
    ['not JSON', 'not json'],
    ['JSON of the wrong shape', JSON.stringify({ runs: 'x' })],
    [
      'a value with an extra key',
      JSON.stringify({
        provider: 'github',
        repository: 'acme/app',
        source: 'github',
        fetchedAt: snapshot.fetchedAt,
        runs: [],
        extra: 1,
      }),
    ],
    [
      'a run with a status outside the enum',
      JSON.stringify({
        provider: 'github',
        repository: 'acme/app',
        source: 'github',
        fetchedAt: snapshot.fetchedAt,
        runs: [{ ...snapshot.runs[0], status: 'hacked' }],
      }),
    ],
  ])('treats %s in the cache as a miss and asks the provider', async (_label, raw) => {
    cache.values.set(key, raw);

    const result = await cached.listRuns(connection);

    expect(result).toEqual(snapshot);
    expect(source.asked).toHaveLength(1);
  });

  it('does not serve runs stored for another repository of the same connection', async () => {
    await cached.listRuns(connection);

    await cached.listRuns({ ...connection, repository: 'acme/other' });

    expect(source.asked).toHaveLength(2);
  });

  it('goes straight to the provider when Redis fails, and says nothing of the failure to the caller', async () => {
    cache.failing = true;

    const first = await cached.listRuns(connection);
    const second = await cached.listRuns(connection);

    expect(first).toEqual(snapshot);
    expect(second).toEqual(snapshot);
    expect(source.asked).toHaveLength(2);
    await expect(cached.invalidate(connection.id)).resolves.toBeUndefined();
  });

  it('does not cache a provider failure', async () => {
    source.listRuns = () => Promise.reject(new Error('provider down'));

    await expect(cached.listRuns(connection)).rejects.toThrow('provider down');

    expect(cache.values.size).toBe(0);
  });

  it('never builds a key from something that is not a uuid', async () => {
    expect(ciRunsKey('ci:*')).toBeNull();
    expect(ciRunsKey('../x')).toBeNull();
    expect(ciRunsKey('')).toBeNull();
    await cached.invalidate('not-a-uuid');
    expect(cache.values.size).toBe(0);
  });
});
