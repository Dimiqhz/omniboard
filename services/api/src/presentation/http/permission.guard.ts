import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@omniboard/contracts';
import { z } from 'zod';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import type { ResourceRef } from '../../application/authorization/resource-ref.js';
import { principalOf, type AuthenticatedRequest } from './current-principal.decorator.js';
import { REQUIRED_PERMISSION_KEY } from './require-permission.decorator.js';
import { ValidationFailedException } from './validation-failed.exception.js';

const RESOURCE_PARAMS = [
  ['organizationId', 'organization'],
  ['projectId', 'project'],
  ['boardId', 'board'],
  ['channelId', 'channel'],
  ['canvasId', 'canvas'],
] as const;

const uuidSchema = z.uuid();

/**
 * A route has `@RequirePermission` but no single resource parameter to check it against. Thrown on
 * request (500) so that the route is never let through unchecked.
 */
export class PermissionRouteConfigurationError extends Error {
  constructor(routeName: string) {
    super(
      `Route ${routeName} requires a permission but has no single organizationId, projectId, boardId, channelId or canvasId parameter.`,
    );
    this.name = 'PermissionRouteConfigurationError';
  }
}

/**
 * Global guard (`APP_GUARD`, after `AccessTokenGuard`) that enforces `@RequirePermission` through
 * `AuthorizeAction`. A route without the marker is open to any authenticated principal.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorize: AuthorizeAction,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRED_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (permission === undefined) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = principalOf(request);
    const resource = this.resourceOf(context, request);
    await this.authorize.execute(principal.userId, resource, permission);
    return true;
  }

  private resourceOf(context: ExecutionContext, request: AuthenticatedRequest): ResourceRef {
    const named = RESOURCE_PARAMS.filter(([param]) => request.params[param] !== undefined);
    const [match] = named;
    if (match === undefined || named.length > 1) {
      throw new PermissionRouteConfigurationError(
        `${context.getClass().name}.${context.getHandler().name}`,
      );
    }
    const [param, kind] = match;
    const id = request.params[param];
    if (typeof id !== 'string' || !uuidSchema.safeParse(id).success) {
      throw new ValidationFailedException([param]);
    }
    return { kind, id };
  }
}
