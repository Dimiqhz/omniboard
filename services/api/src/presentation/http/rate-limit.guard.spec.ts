import { type ExecutionContext, ServiceUnavailableException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type { RateLimitDecision, RateLimiter } from '../../application/auth/rate-limiter.port.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { parseAppConfig } from '../../infrastructure/config/app-config.js';
import { RateLimit, RateLimitGuard, type RateLimitScope } from './rate-limit.guard.js';

const CONFIG = parseAppConfig({
  NODE_ENV: 'test',
  JWT_ACCESS_SECRET: 'rate-limit-spec-secret-0123456789abcdef',
  API_PUBLIC_ORIGIN: 'http://127.0.0.1:3000',
  AUTH_ALLOWED_ORIGINS: 'http://127.0.0.1:5173',
  API_PORT: '3000',
  DATABASE_URL: 'postgresql://app:pw@localhost:5432/omniboard',
  REDIS_URL: 'redis://localhost:6379',
  LOGIN_LIMIT_PER_IP: '5',
  LOGIN_LIMIT_WINDOW_SECONDS: '600',
  HEALTH_LIMIT_PER_MINUTE: '7',
  WEBHOOK_LIMIT_PER_MINUTE: '11',
});

interface ConsumeCall {
  readonly key: string;
  readonly limit: number;
  readonly windowSeconds: number;
}

class RecordingLimiter implements RateLimiter {
  readonly calls: ConsumeCall[] = [];

  constructor(private readonly outcome: RateLimitDecision | Error) {}

  consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitDecision> {
    this.calls.push({ key, limit, windowSeconds });
    return this.outcome instanceof Error
      ? Promise.reject(this.outcome)
      : Promise.resolve(this.outcome);
  }
}

class Routes {
  @RateLimit('login')
  login(): void {}

  @RateLimit('register')
  register(): void {}

  @RateLimit('health')
  health(): void {}

  @RateLimit('invite')
  invite(): void {}

  @RateLimit('webhook')
  webhook(): void {}

  @RateLimit('canvas-write')
  canvasWrite(): void {}

  unlimited(): void {}
}

function handlerOf(name: keyof Routes): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(Routes.prototype, name);
  if (typeof descriptor?.value !== 'function') {
    throw new Error(`Routes.${name} is not a method`);
  }
  return descriptor.value as () => void;
}

const handlers: Readonly<Record<RateLimitScope | 'none', () => void>> = {
  login: handlerOf('login'),
  register: handlerOf('register'),
  health: handlerOf('health'),
  invite: handlerOf('invite'),
  webhook: handlerOf('webhook'),
  'canvas-write': handlerOf('canvasWrite'),
  none: handlerOf('unlimited'),
};

function contextFor(scope: RateLimitScope | 'none', ip: string | undefined): ExecutionContext {
  return {
    getHandler: () => handlers[scope],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => ({ ip }) }),
  } as unknown as ExecutionContext;
}

const ALLOWED: RateLimitDecision = { isAllowed: true, retryAfterSeconds: 0 };
const DENIED: RateLimitDecision = { isAllowed: false, retryAfterSeconds: 42 };

function guardWith(outcome: RateLimitDecision | Error): {
  guard: RateLimitGuard;
  limiter: RecordingLimiter;
} {
  const limiter = new RecordingLimiter(outcome);
  return { guard: new RateLimitGuard(new Reflector(), limiter, CONFIG), limiter };
}

describe('RateLimitGuard', () => {
  it('does not touch the limiter on a route without a scope', async () => {
    const { guard, limiter } = guardWith(DENIED);

    await expect(guard.canActivate(contextFor('none', '198.51.100.1'))).resolves.toBe(true);
    expect(limiter.calls).toEqual([]);
  });

  it('counts a health check per address against HEALTH_LIMIT_PER_MINUTE in a 60-second window', async () => {
    const { guard, limiter } = guardWith(ALLOWED);

    await guard.canActivate(contextFor('health', '198.51.100.1'));

    expect(limiter.calls).toEqual([{ key: 'health:ip:198.51.100.1', limit: 7, windowSeconds: 60 }]);
  });

  it('counts registrations per address against LOGIN_LIMIT_PER_IP', async () => {
    const { guard, limiter } = guardWith(ALLOWED);

    await guard.canActivate(contextFor('register', '198.51.100.1'));

    expect(limiter.calls).toEqual([
      { key: 'register:ip:198.51.100.1', limit: 5, windowSeconds: 600 },
    ]);
  });

  it('counts invitations and role-name checks per address against LOGIN_LIMIT_PER_IP, apart from sign-ins', async () => {
    const { guard, limiter } = guardWith(ALLOWED);

    await guard.canActivate(contextFor('invite', '198.51.100.1'));

    expect(limiter.calls).toEqual([
      { key: 'invite:ip:198.51.100.1', limit: 5, windowSeconds: 600 },
    ]);
  });

  it('counts webhooks per address against WEBHOOK_LIMIT_PER_MINUTE in a 60-second window', async () => {
    const { guard, limiter } = guardWith(ALLOWED);

    await guard.canActivate(contextFor('webhook', '198.51.100.1'));

    expect(limiter.calls).toEqual([
      { key: 'webhook:ip:198.51.100.1', limit: 11, windowSeconds: 60 },
    ]);
  });

  it('keeps the sign-in gate above the ceiling of the login handler, so the handler refuses first', async () => {
    const { guard, limiter } = guardWith(ALLOWED);

    await guard.canActivate(contextFor('login', '198.51.100.1'));

    expect(limiter.calls[0]?.limit).toBeGreaterThan(CONFIG.loginLimitPerIp);
    expect(limiter.calls[0]?.key).toBe('login-gate:ip:198.51.100.1');
  });

  it.each(['login', 'register', 'health', 'invite', 'webhook'] as const)(
    'throws RateLimitedError with the wait of the limiter for %s',
    async (scope) => {
      const { guard } = guardWith(DENIED);

      const error = await guard
        .canActivate(contextFor(scope, '198.51.100.1'))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(RateLimitedError);
      expect((error as RateLimitedError).retryAfterSeconds).toBe(42);
    },
  );

  it.each(['login', 'register', 'invite', 'webhook'] as const)(
    'fails closed for %s: a broken limiter is a 503',
    async (scope) => {
      const { guard } = guardWith(new Error('connect ECONNREFUSED redis://:secret@10.0.0.5:6379'));

      const error = await guard
        .canActivate(contextFor(scope, '198.51.100.1'))
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ServiceUnavailableException);
      expect(JSON.stringify(error)).not.toContain('secret');
    },
  );

  it('fails open for /health: a broken limiter must not hide a Redis outage from the probe', async () => {
    const { guard } = guardWith(new Error('connection closed'));

    await expect(guard.canActivate(contextFor('health', '198.51.100.1'))).resolves.toBe(true);
  });

  it('uses one shared key when the address is unknown, so the limit still applies', async () => {
    const { guard, limiter } = guardWith(ALLOWED);

    await guard.canActivate(contextFor('health', undefined));

    expect(limiter.calls[0]?.key).toBe('health:ip:unknown');
  });
});
