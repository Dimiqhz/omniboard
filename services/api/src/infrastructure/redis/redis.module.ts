import { Inject, Logger, Module, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { ConfigModule } from '../config/config.module.js';
import { BoardCacheInvalidationHandler } from './board-cache-invalidation.handler.js';
import { REDIS_CLIENT } from './redis-client.token.js';
import { RedisHealthProbe } from './redis-health-probe.js';

export { REDIS_CLIENT };

const CONNECT_TIMEOUT_MS = 1_500;
const COMMAND_TIMEOUT_MS = 500;

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        const client = new Redis(config.redisUrl, {
          connectTimeout: CONNECT_TIMEOUT_MS,
          commandTimeout: COMMAND_TIMEOUT_MS,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        });
        client.on('error', (error) => {
          new Logger('RedisClient').warn({
            event: 'redis_client_error',
            errorClass: error.constructor.name,
          });
        });
        return client;
      },
    },
    {
      provide: RedisHealthProbe,
      inject: [REDIS_CLIENT],
      useFactory: (client: Redis) => new RedisHealthProbe(client),
    },
    BoardCacheInvalidationHandler,
  ],
  exports: [RedisHealthProbe, REDIS_CLIENT],
})
export class RedisModule implements OnModuleDestroy {
  constructor(@Inject(REDIS_CLIENT) private readonly client: Redis) {}

  async onModuleDestroy(): Promise<void> {
    if (this.client.status === 'ready') {
      await this.client.quit();
    } else {
      this.client.disconnect();
    }
  }
}
