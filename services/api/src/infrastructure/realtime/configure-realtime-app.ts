import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../config/app-config.js';
import { REDIS_CLIENT } from '../redis/redis-client.token.js';
import { RedisIoAdapter } from './redis-io-adapter.js';

/**
 * Socket.IO setup: the Redis adapter, so that a room spans every API instance, and the server
 * options. Must run before `app.init()` / `app.listen()`.
 */
export function configureRealtimeApp(
  app: INestApplication,
  config: Pick<AppConfig, 'authAllowedOrigins'>,
): void {
  app.useWebSocketAdapter(
    new RedisIoAdapter(app, {
      redis: app.get<Redis>(REDIS_CLIENT),
      allowedOrigins: config.authAllowedOrigins,
    }),
  );
}
