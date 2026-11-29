import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';

/** The caller: the user the access token was issued to. */
export interface Principal {
  readonly userId: string;
}

/** A request after `AccessTokenGuard`; `principal` is set only when the token was genuine. */
export interface AuthenticatedRequest extends Request {
  principal?: Principal;
}

/** Returns the principal of a request; a request the guard did not authenticate is refused. */
export function principalOf(request: AuthenticatedRequest): Principal {
  if (request.principal === undefined) {
    throw new InvalidSessionError('The request is not authenticated.');
  }
  return request.principal;
}

export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal =>
    principalOf(context.switchToHttp().getRequest<AuthenticatedRequest>()),
);
