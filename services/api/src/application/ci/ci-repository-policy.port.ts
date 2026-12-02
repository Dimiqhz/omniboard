import type { CiProvider } from '@omniboard/contracts';

export interface CiRepositoryPolicy {
  /**
   * Whether the server may read this repository with its provider token; a provider without a token
   * reads nothing.
   */
  isAllowed(provider: CiProvider, repository: string): boolean;
}

export const CI_REPOSITORY_POLICY = Symbol('CI_REPOSITORY_POLICY');
