import { Logger } from '@nestjs/common';
import type { CiConnectionRecord } from '../../application/ci/ci-connection-repository.port.js';
import type { CiProvider, CiRunsSnapshot } from '../../application/ci/ci-provider.port.js';
import type { CiRunsInvalidator } from '../../application/ci/ci-runs-invalidator.port.js';
import { CI_RUNS_TTL_SECONDS, ciRunsKey } from '../redis/ci-cache-keys.js';
import type { CiCacheClient } from './ci-cache-client.js';
import { cachedRunsSchema } from './cached-runs.js';

/**
 * Caches a connection's runs in Redis for {@link CI_RUNS_TTL_SECONDS} and drops them on a webhook.
 * On any Redis failure, or a cached value that fails the schema or belongs to another repository,
 * the provider is queried.
 */
export class CachedCiProvider implements CiProvider, CiRunsInvalidator {
  private readonly logger = new Logger(CachedCiProvider.name);

  constructor(
    private readonly cache: CiCacheClient,
    private readonly source: CiProvider,
  ) {}

  async listRuns(connection: CiConnectionRecord): Promise<CiRunsSnapshot> {
    const key = ciRunsKey(connection.id);
    if (key === null) return this.source.listRuns(connection);
    const cached = await this.read(key, connection);
    if (cached !== null) return cached;
    const snapshot = await this.source.listRuns(connection);
    await this.write(key, connection, snapshot);
    return snapshot;
  }

  async invalidate(connectionId: string): Promise<void> {
    const key = ciRunsKey(connectionId);
    if (key === null) return;
    try {
      await this.cache.del(key);
    } catch (error) {
      this.logFailure('invalidate', error);
    }
  }

  private async read(key: string, connection: CiConnectionRecord): Promise<CiRunsSnapshot | null> {
    let raw: string | null;
    try {
      raw = await this.cache.get(key);
    } catch (error) {
      this.logFailure('read', error);
      return null;
    }
    if (raw === null) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    const result = cachedRunsSchema.safeParse(parsed);
    if (!result.success) return null;
    const { provider, repository, source, fetchedAt, runs } = result.data;
    const isForThisConnection =
      provider === connection.provider && repository === connection.repository;
    return isForThisConnection ? { source, fetchedAt, runs } : null;
  }

  private async write(
    key: string,
    connection: CiConnectionRecord,
    snapshot: CiRunsSnapshot,
  ): Promise<void> {
    const value = {
      provider: connection.provider,
      repository: connection.repository,
      ...snapshot,
    };
    try {
      await this.cache.set(key, JSON.stringify(value), 'EX', CI_RUNS_TTL_SECONDS);
    } catch (error) {
      this.logFailure('write', error);
    }
  }

  /** Logs only the error class, since the message may contain the Redis address and password. */
  private logFailure(operation: string, error: unknown): void {
    this.logger.warn({
      event: 'ci_cache_unavailable',
      operation,
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
    });
  }
}
