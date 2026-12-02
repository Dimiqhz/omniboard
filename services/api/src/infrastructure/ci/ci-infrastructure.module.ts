import { Module } from '@nestjs/common';
import type { CiProvider } from '@omniboard/contracts';
import type { Redis } from 'ioredis';
import { CI_REPOSITORY_POLICY } from '../../application/ci/ci-repository-policy.port.js';
import { CI_PROVIDER } from '../../application/ci/ci-provider.port.js';
import { CI_RUNS_INVALIDATOR } from '../../application/ci/ci-runs-invalidator.port.js';
import type { Clock } from '../../application/clock.port.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { ConfigModule } from '../config/config.module.js';
import { REDIS_CLIENT } from '../redis/redis-client.token.js';
import { RedisModule } from '../redis/redis.module.js';
import { CachedCiProvider } from './cached-ci-provider.js';
import { CI_FETCH, type CiFetch } from './ci-fetch.token.js';
import { ConfiguredCiRepositoryPolicy } from './configured-ci-repository-policy.js';
import { DemoCiProvider } from './demo-ci-provider.js';
import { GithubCiProvider } from './github-ci-provider.js';
import { GitlabCiProvider } from './gitlab-ci-provider.js';
import { RoutingCiProvider } from './routing-ci-provider.js';

const systemClock: Clock = { now: () => new Date() };

function configuredPolicy(config: AppConfig): ConfiguredCiRepositoryPolicy {
  const withToken = new Set<CiProvider>();
  if (config.githubToken !== undefined) withToken.add('github');
  if (config.gitlabToken !== undefined) withToken.add('gitlab');
  return new ConfiguredCiRepositoryPolicy(withToken, config.ciAllowedOwners);
}

/** Provides the CI provider adapters behind one cache, which webhooks also invalidate. */
@Module({
  imports: [ConfigModule, RedisModule],
  providers: [
    { provide: CI_FETCH, useValue: fetch },
    {
      provide: CI_REPOSITORY_POLICY,
      inject: [APP_CONFIG],
      useFactory: configuredPolicy,
    },
    {
      provide: CI_PROVIDER,
      inject: [APP_CONFIG, CI_FETCH, REDIS_CLIENT, CI_REPOSITORY_POLICY],
      useFactory: (
        config: AppConfig,
        ciFetch: CiFetch,
        redis: Redis,
        policy: ConfiguredCiRepositoryPolicy,
      ) => {
        const github =
          config.githubToken === undefined
            ? undefined
            : new GithubCiProvider(config.githubToken, ciFetch, systemClock);
        const gitlab =
          config.gitlabToken === undefined
            ? undefined
            : new GitlabCiProvider(config.gitlabToken, config.gitlabBaseUrl, ciFetch, systemClock);
        const routing = new RoutingCiProvider(
          { github, gitlab, demo: new DemoCiProvider(systemClock) },
          policy,
        );
        return new CachedCiProvider(redis, routing);
      },
    },
    { provide: CI_RUNS_INVALIDATOR, useExisting: CI_PROVIDER },
  ],
  exports: [CI_PROVIDER, CI_RUNS_INVALIDATOR, CI_REPOSITORY_POLICY],
})
export class CiInfrastructureModule {}
