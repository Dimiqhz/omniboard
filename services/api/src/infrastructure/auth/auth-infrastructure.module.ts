import { Module } from '@nestjs/common';
import { ACCESS_TOKEN_ISSUER } from '../../application/auth/access-token-issuer.port.js';
import { ACCESS_TOKEN_VERIFIER } from '../../application/auth/access-token-verifier.port.js';
import {
  LOGIN_RATE_LIMITS,
  type LoginRateLimits,
} from '../../application/auth/login-rate-limits.port.js';
import { PASSWORD_HASHER } from '../../application/auth/password-hasher.port.js';
import { RATE_LIMITER } from '../../application/auth/rate-limiter.port.js';
import { REFRESH_SESSION_STORE } from '../../application/auth/refresh-session-store.port.js';
import { APP_CONFIG, type AppConfig } from '../config/app-config.js';
import { ConfigModule } from '../config/config.module.js';
import { REDIS_CLIENT } from '../redis/redis-client.token.js';
import { RedisModule } from '../redis/redis.module.js';
import { Argon2PasswordHasher } from './argon2-password-hasher.js';
import { JoseAccessTokens } from './jose-access-tokens.js';
import { RedisRateLimiter } from './redis-rate-limiter.js';
import { RedisRefreshSessionStore } from './redis-refresh-session-store.js';
import type { Redis } from 'ioredis';

const systemClock = { now: () => new Date() };

/** Adapters of the auth ports that need no database: hashing, JWT, Redis state and rate limits. */
@Module({
  imports: [ConfigModule, RedisModule],
  providers: [
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    {
      provide: JoseAccessTokens,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        new JoseAccessTokens(
          { secret: config.jwtAccessSecret, origin: config.apiPublicOrigin },
          systemClock,
        ),
    },
    { provide: ACCESS_TOKEN_ISSUER, useExisting: JoseAccessTokens },
    { provide: ACCESS_TOKEN_VERIFIER, useExisting: JoseAccessTokens },
    {
      provide: REFRESH_SESSION_STORE,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) => new RedisRefreshSessionStore(redis),
    },
    {
      provide: RATE_LIMITER,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) => new RedisRateLimiter(redis),
    },
    {
      provide: LOGIN_RATE_LIMITS,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): LoginRateLimits => ({
        perIp: config.loginLimitPerIp,
        perEmail: config.loginLimitPerEmail,
        windowSeconds: config.loginLimitWindowSeconds,
      }),
    },
  ],
  exports: [
    PASSWORD_HASHER,
    ACCESS_TOKEN_ISSUER,
    ACCESS_TOKEN_VERIFIER,
    REFRESH_SESSION_STORE,
    RATE_LIMITER,
    LOGIN_RATE_LIMITS,
  ],
})
export class AuthInfrastructureModule {}
