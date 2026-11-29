import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { APP_CONFIG, type AppConfig } from '../../infrastructure/config/app-config.js';

/**
 * `form`: sign-in and registration forms, which only the API origin may post. `cookie`: refresh and
 * logout, which also accept a client origin.
 */
export type OriginPolicyKind = 'form' | 'cookie';

const ORIGIN_POLICY_KEY = Symbol('ORIGIN_POLICY');

export const OriginPolicy = (kind: OriginPolicyKind) => SetMetadata(ORIGIN_POLICY_KEY, kind);

/** Refuses a missing or `null` `Origin`: a browser always sends one on a cross-site POST. */
export function isOriginAllowed(
  kind: OriginPolicyKind,
  origin: string | undefined,
  config: Pick<AppConfig, 'apiPublicOrigin' | 'authAllowedOrigins'>,
): boolean {
  if (origin === undefined) return false;
  if (origin === config.apiPublicOrigin) return true;
  return kind === 'cookie' && config.authAllowedOrigins.includes(origin);
}

/**
 * CSRF defence in addition to `SameSite=Strict`; runs before the rate limit so that a forged
 * request consumes no quota.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const kind = this.reflector.getAllAndOverride<OriginPolicyKind | undefined>(ORIGIN_POLICY_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (kind === undefined) return true;
    const request = context.switchToHttp().getRequest<Request>();
    if (!isOriginAllowed(kind, request.headers.origin, this.config)) {
      throw new ForbiddenError('Request origin is not allowed.');
    }
    return true;
  }
}
