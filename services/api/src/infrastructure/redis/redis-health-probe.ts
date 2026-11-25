import type { Redis } from 'ioredis';
import type { HealthProbe } from '../../application/health/health-probe.port.js';

export class RedisHealthProbe implements HealthProbe {
  readonly name = 'redis';

  constructor(private readonly client: Redis) {}

  async check(): Promise<void> {
    await this.client.ping();
  }
}
