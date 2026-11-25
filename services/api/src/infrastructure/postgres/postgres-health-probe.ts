import type { Pool } from 'pg';
import type { HealthProbe } from '../../application/health/health-probe.port.js';

export class PostgresHealthProbe implements HealthProbe {
  readonly name = 'postgres';

  constructor(private readonly pool: Pool) {}

  async check(): Promise<void> {
    await this.pool.query('SELECT 1');
  }
}
