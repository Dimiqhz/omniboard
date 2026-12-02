import type { CiProvider } from '@omniboard/contracts';
import type { CiRepositoryPolicy } from '../../application/ci/ci-repository-policy.port.js';
import { isRepositoryOwnerAllowed } from '../../domain/ci/repository-owner.js';

/**
 * Allows a provider with a server token to read only repositories of owners in `CI_ALLOWED_OWNERS`,
 * since the token can read everything its account sees. A provider without a token reads none.
 */
export class ConfiguredCiRepositoryPolicy implements CiRepositoryPolicy {
  constructor(
    private readonly providersWithToken: ReadonlySet<CiProvider>,
    private readonly allowedOwners: readonly string[],
  ) {}

  isAllowed(provider: CiProvider, repository: string): boolean {
    if (!this.providersWithToken.has(provider)) return true;
    return isRepositoryOwnerAllowed(repository, this.allowedOwners);
  }
}
