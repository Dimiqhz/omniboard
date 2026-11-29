import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ACCESS_TOKEN_VERIFIER,
  type AccessTokenVerifier,
} from '../../application/auth/access-token-verifier.port.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import type { AuthenticatedRequest } from './current-principal.decorator.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

const BEARER_PATTERN = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i;

function bearerToken(header: string | undefined): string | undefined {
  return header === undefined ? undefined : BEARER_PATTERN.exec(header)?.[1];
}

/**
 * Global guard (`APP_GUARD`): every route needs a genuine access JWT unless marked `@Public()`.
 * Sets `request.principal` for handlers and `PermissionGuard`.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(ACCESS_TOKEN_VERIFIER) private readonly accessTokens: AccessTokenVerifier,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic === true) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerToken(request.headers.authorization);
    const claims = token === undefined ? null : await this.accessTokens.verify(token);
    if (claims === null) throw new InvalidSessionError('Access token is missing or invalid.');
    request.principal = { userId: claims.userId };
    return true;
  }
}
