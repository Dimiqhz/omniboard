import { Logger } from '@nestjs/common';
import { healthResponseSchema } from '@omniboard/contracts';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { GetHealthHandler, HEALTH_CHECK_TIMEOUT_MS } from './get-health.handler.js';
import type { HealthProbe, HealthProbeName } from './health-probe.port.js';

function probe(name: HealthProbeName, check: () => Promise<void>): HealthProbe {
  return { name, check };
}

const up = (): Promise<void> => Promise.resolve();

describe('GetHealthHandler', () => {
  let warn: MockInstance<Logger['warn']>;

  beforeEach(() => {
    warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('returns ok when every probe is up', async () => {
    const handler = new GetHealthHandler([probe('postgres', up), probe('redis', up)]);

    const result = await handler.execute();

    expect(healthResponseSchema.parse(result)).toEqual({
      status: 'ok',
      checks: { postgres: 'up', redis: 'up' },
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns error and marks only the failed probe as down', async () => {
    const handler = new GetHealthHandler([
      probe('postgres', up),
      probe('redis', () =>
        Promise.reject(new TypeError('connect ECONNREFUSED redis://:pw@10.0.0.5')),
      ),
    ]);

    const result = await handler.execute();

    expect(result).toEqual({ status: 'error', checks: { postgres: 'up', redis: 'down' } });
  });

  it('logs the probe name and error class without the error message', async () => {
    const handler = new GetHealthHandler([
      probe('postgres', () => Promise.reject(new TypeError('postgres://u:s3cr3t@db/app refused'))),
      probe('redis', up),
    ]);

    await handler.execute();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith({
      event: 'health_probe_failed',
      probe: 'postgres',
      errorClass: 'TypeError',
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('s3cr3t');
  });

  it('marks a probe that throws synchronously as down', async () => {
    const handler = new GetHealthHandler([
      probe('postgres', up),
      probe('redis', () => {
        throw new RangeError('boom');
      }),
    ]);

    const result = await handler.execute();

    expect(result.checks).toEqual({ postgres: 'up', redis: 'down' });
  });

  it('marks a missing probe as down', async () => {
    const handler = new GetHealthHandler([probe('postgres', up)]);

    const result = await handler.execute();

    expect(result).toEqual({ status: 'error', checks: { postgres: 'up', redis: 'down' } });
  });

  it('marks a hanging probe as down after the timeout without waiting for it', async () => {
    vi.useFakeTimers();
    const handler = new GetHealthHandler([
      probe('postgres', up),
      probe('redis', () => new Promise<void>(() => undefined)),
    ]);

    const pending = handler.execute();
    await vi.advanceTimersByTimeAsync(HEALTH_CHECK_TIMEOUT_MS);
    const result = await pending;

    expect(result).toEqual({ status: 'error', checks: { postgres: 'up', redis: 'down' } });
    expect(warn).toHaveBeenCalledWith({
      event: 'health_probe_failed',
      probe: 'redis',
      errorClass: 'HealthProbeTimeoutError',
    });
  });

  it('clears the timeout timer when probes finish in time', async () => {
    vi.useFakeTimers();
    const handler = new GetHealthHandler([probe('postgres', up), probe('redis', up)]);

    await handler.execute();

    expect(vi.getTimerCount()).toBe(0);
  });
});
