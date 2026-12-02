/** Drops the cached runs of a connection so the next read queries the provider again. */
export interface CiRunsInvalidator {
  /** Never throws: an unavailable cache has nothing to drop. */
  invalidate(connectionId: string): Promise<void>;
}

export const CI_RUNS_INVALIDATOR = Symbol('CI_RUNS_INVALIDATOR');
