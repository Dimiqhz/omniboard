import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import helmet from 'helmet';
import { GetHealthHandler } from './application/health/get-health.handler.js';
import { HEALTH_PROBES, type HealthProbe } from './application/health/health-probe.port.js';
import { ConfigModule } from './infrastructure/config/config.module.js';
import { PostgresHealthProbe } from './infrastructure/postgres/postgres-health-probe.js';
import { PostgresModule } from './infrastructure/postgres/postgres.module.js';
import { RedisHealthProbe } from './infrastructure/redis/redis-health-probe.js';
import { RedisModule } from './infrastructure/redis/redis.module.js';
import { HttpModule } from './presentation/http/http.module.js';

/** Composition root: the only place where the layers are wired together. */
@Module({
  imports: [CqrsModule.forRoot(), ConfigModule, PostgresModule, RedisModule, HttpModule],
  providers: [
    GetHealthHandler,
    {
      provide: HEALTH_PROBES,
      inject: [PostgresHealthProbe, RedisHealthProbe],
      useFactory: (postgres: HealthProbe, redis: HealthProbe): readonly HealthProbe[] => [
        postgres,
        redis,
      ],
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(helmet()).forRoutes({ path: '{*path}', method: RequestMethod.ALL });
  }
}
