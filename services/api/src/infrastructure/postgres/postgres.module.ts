import { Inject, Logger, Module, type OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { ConfigModule } from '../config/config.module.js';
import { PostgresHealthProbe } from './postgres-health-probe.js';

export const PG_POOL = Symbol('PG_POOL');

const POOL_MAX_CONNECTIONS = 5;
const CONNECTION_TIMEOUT_MS = 1_500;
const STATEMENT_TIMEOUT_MS = 1_500;

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: PG_POOL,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        const pool = new Pool({
          connectionString: config.databaseUrl,
          max: POOL_MAX_CONNECTIONS,
          connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
          statement_timeout: STATEMENT_TIMEOUT_MS,
        });
        pool.on('error', (error) => {
          new Logger('PostgresPool').warn({
            event: 'pg_pool_error',
            errorClass: error.constructor.name,
          });
        });
        return pool;
      },
    },
    {
      provide: PostgresHealthProbe,
      inject: [PG_POOL],
      useFactory: (pool: Pool) => new PostgresHealthProbe(pool),
    },
  ],
  exports: [PG_POOL, PostgresHealthProbe],
})
export class PostgresModule implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
