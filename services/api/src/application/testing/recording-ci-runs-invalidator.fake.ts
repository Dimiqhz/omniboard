import type { CiRunsInvalidator } from '../ci/ci-runs-invalidator.port.js';

export class RecordingCiRunsInvalidator implements CiRunsInvalidator {
  readonly invalidated: string[] = [];

  invalidate(connectionId: string): Promise<void> {
    this.invalidated.push(connectionId);
    return Promise.resolve();
  }
}
