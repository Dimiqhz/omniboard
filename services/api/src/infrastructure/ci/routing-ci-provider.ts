import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import type { CiRepositoryPolicy } from '../../application/ci/ci-repository-policy.port.js';
import type { CiProvider, CiRunsSnapshot } from '../../application/ci/ci-provider.port.js';

export interface CiProviderSources {
  /** Present only when `GITHUB_TOKEN` is set. */
  readonly github: CiProvider | undefined;
  /** Present only when `GITLAB_TOKEN` is set. */
  readonly gitlab: CiProvider | undefined;
  readonly demo: CiProvider;
}

/**
 * Routes a connection to its provider's adapter, or to the demo source if the provider has no token
 * or the policy no longer allows the repository.
 */
export class RoutingCiProvider implements CiProvider {
  constructor(
    private readonly sources: CiProviderSources,
    private readonly policy: CiRepositoryPolicy,
  ) {}

  listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot> {
    const adapter = this.sources[connection.provider];
    const allowed = this.policy.isAllowed(connection.provider, connection.repository);
    return (adapter === undefined || !allowed ? this.sources.demo : adapter).listRuns(connection);
  }
}
