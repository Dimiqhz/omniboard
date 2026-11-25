import { Inject, Logger } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { HealthResponse } from '@omniboard/contracts';
import { GetHealthQuery } from './get-health.query.js';
import { HEALTH_PROBES, type HealthProbe } from './health-probe.port.js';

export const HEALTH_CHECK_TIMEOUT_MS = 2_000;

export class HealthProbeTimeoutError extends Error {
  constructor(probeName: string, timeoutMs: number) {
    super(`Health probe "${probeName}" did not finish within ${String(timeoutMs)} ms`);
    this.name = 'HealthProbeTimeoutError';
  }
}

@QueryHandler(GetHealthQuery)
export class GetHealthHandler implements IQueryHandler<GetHealthQuery, HealthResponse> {
  private readonly logger = new Logger(GetHealthHandler.name);

  constructor(@Inject(HEALTH_PROBES) private readonly probes: readonly HealthProbe[]) {}

  async execute(): Promise<HealthResponse> {
    const checks: HealthResponse['checks'] = { postgres: 'down', redis: 'down' };
    const outcomes = await Promise.all(this.probes.map((probe) => this.runProbe(probe)));
    for (const { name, isUp } of outcomes) {
      checks[name] = isUp ? 'up' : 'down';
    }
    const isHealthy = Object.values(checks).every((state) => state === 'up');
    return { status: isHealthy ? 'ok' : 'error', checks };
  }

  private async runProbe(probe: HealthProbe) {
    try {
      await withTimeout(probe, HEALTH_CHECK_TIMEOUT_MS);
      return { name: probe.name, isUp: true };
    } catch (error) {
      this.logger.warn({
        event: 'health_probe_failed',
        probe: probe.name,
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
      return { name: probe.name, isUp: false };
    }
  }
}

async function withTimeout(probe: HealthProbe, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new HealthProbeTimeoutError(probe.name, timeoutMs));
    }, timeoutMs);
  });
  try {
    await Promise.race([probe.check(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
