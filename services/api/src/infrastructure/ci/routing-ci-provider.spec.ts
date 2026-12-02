import { describe, expect, it } from 'vitest';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import { FakeCiProvider } from '../../application/testing/fake-ci-provider.fake.js';
import type { CiRepositoryPolicy } from '../../application/ci/ci-repository-policy.port.js';
import { RoutingCiProvider } from './routing-ci-provider.js';

const base: CiConnectionRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  projectKey: 'OMNI',
  provider: 'github',
  repository: 'acme/app',
  createdAt: new Date('2026-11-26T09:00:00.000Z'),
};

const allowAll: CiRepositoryPolicy = { isAllowed: () => true };

describe('RoutingCiProvider', () => {
  it('uses the adapter of the provider when it has a token', async () => {
    const github = new FakeCiProvider();
    const gitlab = new FakeCiProvider();
    const demo = new FakeCiProvider();
    const routing = new RoutingCiProvider({ github, gitlab, demo }, allowAll);

    await routing.listRuns(base);
    await routing.listRuns({ ...base, provider: 'gitlab', repository: 'a/b' });

    expect([github.asked.length, gitlab.asked.length, demo.asked.length]).toEqual([1, 1, 0]);
  });

  it('falls back to the demo source for a provider without a token, and only for that one', async () => {
    const github = new FakeCiProvider();
    const demo = new FakeCiProvider();
    const routing = new RoutingCiProvider({ github, gitlab: undefined, demo }, allowAll);

    await routing.listRuns({ ...base, provider: 'gitlab', repository: 'a/b' });
    await routing.listRuns(base);

    expect([github.asked.length, demo.asked.length]).toEqual([1, 1]);
  });

  it('sends a repository the policy refuses to the demo source and never to the adapter', async () => {
    const github = new FakeCiProvider();
    const demo = new FakeCiProvider();
    const routing = new RoutingCiProvider(
      { github, gitlab: undefined, demo },
      { isAllowed: () => false },
    );

    await routing.listRuns(base);

    expect([github.asked.length, demo.asked.length]).toEqual([0, 1]);
  });
});
