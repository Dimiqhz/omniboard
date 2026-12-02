import type { PipelineRun, PipelineSource } from '@omniboard/contracts';
import type { CiConnectionRecord } from './ci-connection-repository.port.js';

/** A run as reported by a provider, before linking to cards. */
export type ProviderRun = Omit<PipelineRun, 'cardKeys' | 'cards'>;

export interface CiRunsSnapshot {
  readonly source: PipelineSource;
  /** ISO-8601 UTC time when the provider was queried. */
  readonly fetchedAt: string;
  /** The latest runs, newest first. */
  readonly runs: readonly ProviderRun[];
}

export interface CiProvider {
  /** Throws `CiProviderUnavailableError` when the provider cannot answer. */
  listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot>;
}

export const CI_PROVIDER = Symbol('CI_PROVIDER');
