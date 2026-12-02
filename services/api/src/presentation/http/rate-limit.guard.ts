import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RATE_LIMITER, type RateLimiter } from '../../application/auth/rate-limiter.port.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { APP_CONFIG, type AppConfig } from '../../infrastructure/config/app-config.js';
import type { AuthenticatedRequest } from './current-principal.decorator.js';

export type RateLimitScope =
  'login' | 'register' | 'health' | 'invite' | 'webhook' | 'canvas-write';

interface RateLimitPolicy {
  readonly keyPrefix: string;
  readonly limit: (config: AppConfig) => number;
  readonly windowSeconds: (config: AppConfig) => number;
  /**
   * Behaviour when the limiter is down: `true` lets the request through, `false` answers 503.
   * Sign-in and registration fail closed to prevent brute force; `/health` fails open so it can
   * report that Redis is down.
   */
  readonly isFailOpen: boolean;
  readonly isPerUser?: boolean;
}

const SECONDS_PER_MINUTE = 60;
const CANVAS_WRITE_LIMIT_PER_MINUTE = 10;
/**
 * Multiplier for the gate ceiling over the `LoginHandler` per-IP and per-email limits, so that the
 * handler refuses first and journals the attempt. The gate is a flood backstop and answers 503 when
 * the limiter is unavailable.
 */
const LOGIN_GATE_HEADROOM_FACTOR = 2;

const POLICIES: Readonly<Record<RateLimitScope, RateLimitPolicy>> = {
  login: {
    keyPrefix: 'login-gate:ip',
    limit: (config) => config.loginLimitPerIp * LOGIN_GATE_HEADROOM_FACTOR,
    windowSeconds: (config) => config.loginLimitWindowSeconds,
    isFailOpen: false,
  },
  register: {
    keyPrefix: 'register:ip',
    limit: (config) => config.loginLimitPerIp,
    windowSeconds: (config) => config.loginLimitWindowSeconds,
    isFailOpen: false,
  },
  invite: {
    keyPrefix: 'invite:ip',
    limit: (config) => config.loginLimitPerIp,
    windowSeconds: (config) => config.loginLimitWindowSeconds,
    isFailOpen: false,
  },
  webhook: {
    keyPrefix: 'webhook:ip',
    limit: (config) => config.webhookLimitPerMinute,
    windowSeconds: () => SECONDS_PER_MINUTE,
    isFailOpen: false,
  },
  'canvas-write': {
    keyPrefix: 'canvas-write:user',
    limit: () => CANVAS_WRITE_LIMIT_PER_MINUTE,
    windowSeconds: () => SECONDS_PER_MINUTE,
    isFailOpen: false,
    isPerUser: true,
  },
  health: {
    keyPrefix: 'health:ip',
    limit: (config) => config.healthLimitPerMinute,
    windowSeconds: () => SECONDS_PER_MINUTE,
    isFailOpen: true,
  },
};

const RATE_LIMIT_SCOPE_KEY = Symbol('RATE_LIMIT_SCOPE');
const UNKNOWN_CLIENT_ADDRESS = 'unknown';

/** The caller's address as Express resolves it under the configured `trust proxy`. */
export function clientAddress(request: Request): string {
  return request.ip ?? UNKNOWN_CLIENT_ADDRESS;
}

function subjectOf(policy: RateLimitPolicy, request: Request): string {
  const userId =
    policy.isPerUser === true ? (request as AuthenticatedRequest).principal?.userId : undefined;
  return userId ?? clientAddress(request);
}

export const RateLimit = (scope: RateLimitScope) => SetMetadata(RATE_LIMIT_SCOPE_KEY, scope);

/**
 * Per-IP route limit, applied from the `@RateLimit` scope or by a handler calling `enforce`.
 * `request.ip` is the socket address unless `TRUST_PROXY` is set, so `X-Forwarded-For` cannot
 * choose the key on a direct connection.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    @Inject(RATE_LIMITER) private readonly rateLimiter: RateLimiter,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const scope = this.reflector.getAllAndOverride<RateLimitScope | undefined>(
      RATE_LIMIT_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (scope === undefined) return true;
    await this.enforce(scope, context.switchToHttp().getRequest<Request>());
    return true;
  }

  /**
   * Counts the request; throws `RateLimitedError` over the limit, and 503 when the limiter is down
   * and the scope fails closed.
   */
  async enforce(scope: RateLimitScope, request: Request): Promise<void> {
    const policy = POLICIES[scope];
    try {
      const decision = await this.rateLimiter.consume(
        `${policy.keyPrefix}:${subjectOf(policy, request)}`,
        policy.limit(this.config),
        policy.windowSeconds(this.config),
      );
      if (!decision.isAllowed) {
        throw new RateLimitedError('Too many requests.', decision.retryAfterSeconds);
      }
    } catch (error) {
      if (error instanceof RateLimitedError) throw error;
      this.logger.warn({
        event: 'rate_limiter_unavailable',
        scope,
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
      if (!policy.isFailOpen) throw new ServiceUnavailableException();
    }
  }
}
