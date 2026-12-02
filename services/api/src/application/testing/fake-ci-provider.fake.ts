import type { CiConnectionRecord } from '../ci/ci-connection-repository.port.js';
import type { CiProvider, CiRunsSnapshot } from '../ci/ci-provider.port.js';

/** A `CiProvider` that returns a preset snapshot and records whom it was asked about. */
export class FakeCiProvider implements CiProvider {
  snapshot: CiRunsSnapshot = {
    source: 'demo',
    fetchedAt: '2026-11-26T09:00:00.000Z',
    runs: [],
  };
  readonly asked: CiConnectionRecord[] = [];

  listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot> {
    this.asked.push(connection);
    return Promise.resolve(this.snapshot);
  }
}
