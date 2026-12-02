import { pipelineRunSchema } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import { FixedClock } from '../../application/testing/fixed-clock.fake.js';
import { extractCardKeys } from '../../domain/ci/card-key.js';
import { DemoCiProvider } from './demo-ci-provider.js';

const connection: CiConnectionRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  projectId: '22222222-2222-4222-8222-222222222222',
  projectKey: 'OMNI',
  provider: 'github',
  repository: 'acme/app',
  createdAt: new Date('2026-11-26T09:00:00.000Z'),
};

const provider = new DemoCiProvider(new FixedClock());

describe('DemoCiProvider', () => {
  it('is marked as the demo source', async () => {
    expect((await provider.listRuns(connection)).source).toBe('demo');
  });

  it('answers the same for the same repository and differently for another', async () => {
    const first = await provider.listRuns(connection);
    const again = await new DemoCiProvider(new FixedClock()).listRuns(connection);
    const other = await provider.listRuns({ ...connection, repository: 'acme/other' });

    expect(again).toEqual(first);
    expect(other.runs.map((run) => run.commitSha)).not.toEqual(
      first.runs.map((run) => run.commitSha),
    );
  });

  it('produces valid, newest-first runs of a believable mix', async () => {
    const { runs } = await provider.listRuns(connection);

    expect(runs.length).toBeGreaterThanOrEqual(10);
    expect(runs.length).toBeLessThanOrEqual(20);
    for (const run of runs) {
      expect(pipelineRunSchema.omit({ cardKeys: true, cards: true }).safeParse(run).success).toBe(
        true,
      );
    }
    const times = runs.map((run) => Date.parse(run.startedAt ?? ''));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(new Set(runs.map((run) => run.status)).size).toBeGreaterThan(1);
    expect(runs.filter((run) => run.status === 'success').length).toBeGreaterThan(runs.length / 2);
    expect(runs.every((run) => run.webUrl === null)).toBe(true);
  });

  it('writes card keys of the project into branches and messages, so linking has something to find', async () => {
    const { runs } = await provider.listRuns(connection);

    const linked = runs.filter(
      (run) => extractCardKeys(`${run.branch ?? ''}\n${run.commitMessage}`, 'OMNI').length > 0,
    );
    expect(linked.length).toBeGreaterThan(0);
  });

  it('keeps a running run without a duration', async () => {
    for (const repository of ['a/a', 'a/b', 'a/c', 'a/d', 'a/e', 'a/f', 'a/g', 'a/h']) {
      const { runs } = await provider.listRuns({ ...connection, repository });
      for (const run of runs) {
        expect(run.durationSeconds === null).toBe(run.status === 'running');
      }
    }
  });
});
