import { Inject, Injectable } from '@nestjs/common';
import type { Permission } from '@omniboard/contracts';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import type { ResourceRef } from './resource-ref.js';
import {
  RESOURCE_SCOPE_RESOLVER,
  type ResourceScopeResolver,
} from './resource-scope-resolver.port.js';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The single decision point for whether a principal may act on a resource, used by the REST guard
 * and the Socket.IO gateway. Deny by default: no membership, a missing permission, a nonexistent
 * resource and a malformed id all give the same `ForbiddenError`.
 */
@Injectable()
export class AuthorizeAction {
  constructor(@Inject(RESOURCE_SCOPE_RESOLVER) private readonly resolver: ResourceScopeResolver) {}

  async execute(principalId: string, resource: ResourceRef, permission: Permission): Promise<void> {
    if (!UUID_PATTERN.test(resource.id)) {
      throw new ForbiddenError('Action is not permitted.');
    }
    const permissions = await this.resolver.findMemberPermissions(principalId, resource);
    if (permissions === null || !permissions.includes(permission)) {
      throw new ForbiddenError('Action is not permitted.');
    }
  }
}
