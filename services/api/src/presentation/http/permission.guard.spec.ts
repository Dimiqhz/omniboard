import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { InMemoryResourceScopeResolver } from '../../application/testing/in-memory-resource-scope-resolver.fake.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import type { AuthenticatedRequest, Principal } from './current-principal.decorator.js';
import { PermissionGuard, PermissionRouteConfigurationError } from './permission.guard.js';
import { RequirePermission } from './require-permission.decorator.js';
import { ValidationFailedException } from './validation-failed.exception.js';

const ORGANIZATION_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PRINCIPAL_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const BOARD_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';

class OpenRoutes {}

@RequirePermission('board:update')
class CardWriteRoutes {}

@RequirePermission('board:delete')
class BoardManageRoutes {}

@RequirePermission('users:update')
class UserRoutes {}

function setup() {
  const resolver = new InMemoryResourceScopeResolver();
  resolver.addResource({ kind: 'board', id: BOARD_ID }, ORGANIZATION_ID);
  resolver.addResource({ kind: 'project', id: PROJECT_ID }, ORGANIZATION_ID);
  resolver.addMembership(ORGANIZATION_ID, PRINCIPAL_ID, 'member');
  return { resolver, guard: new PermissionGuard(new Reflector(), new AuthorizeAction(resolver)) };
}

function contextOf(
  routes: new () => object,
  params: Record<string, string>,
  principal: Principal | null = { userId: PRINCIPAL_ID },
) {
  const request: Partial<AuthenticatedRequest> = { params };
  if (principal !== null) request.principal = principal;
  return new ExecutionContextHost([request], routes, () => undefined);
}

describe('PermissionGuard', () => {
  it('lets a route without @RequirePermission through, without a lookup', async () => {
    const { guard, resolver } = setup();

    await expect(guard.canActivate(contextOf(OpenRoutes, {}))).resolves.toBe(true);

    expect(resolver.lookups).toEqual([]);
  });

  it('checks the permission on the board named by :boardId', async () => {
    const { guard, resolver } = setup();

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { boardId: BOARD_ID })),
    ).resolves.toBe(true);

    expect(resolver.lookups).toEqual([
      { principalId: PRINCIPAL_ID, resource: { kind: 'board', id: BOARD_ID } },
    ]);
  });

  it('checks the permission on the project named by :projectId', async () => {
    const { guard, resolver } = setup();

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { projectId: PROJECT_ID })),
    ).resolves.toBe(true);

    expect(resolver.lookups).toEqual([
      { principalId: PRINCIPAL_ID, resource: { kind: 'project', id: PROJECT_ID } },
    ]);
  });

  it('checks the permission on the organization named by :organizationId', async () => {
    const { guard, resolver } = setup();
    resolver.addMembership(ORGANIZATION_ID, PRINCIPAL_ID, 'member', ['users:view', 'users:update']);

    await expect(
      guard.canActivate(contextOf(UserRoutes, { organizationId: ORGANIZATION_ID })),
    ).resolves.toBe(true);

    expect(resolver.lookups).toEqual([
      { principalId: PRINCIPAL_ID, resource: { kind: 'organization', id: ORGANIZATION_ID } },
    ]);
  });

  it('refuses an organization the principal does not belong to', async () => {
    const { guard } = setup();
    const otherOrganizationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    await expect(
      guard.canActivate(contextOf(UserRoutes, { organizationId: otherOrganizationId })),
    ).rejects.toThrow(ForbiddenError);
  });

  it('refuses a plain member the user management of the organization', async () => {
    const { guard } = setup();

    await expect(
      guard.canActivate(contextOf(UserRoutes, { organizationId: ORGANIZATION_ID })),
    ).rejects.toThrow(ForbiddenError);
  });

  it('answers a malformed :organizationId with the validation error, without a lookup', async () => {
    const { guard, resolver } = setup();

    const refusal = await guard
      .canActivate(contextOf(UserRoutes, { organizationId: 'not-a-uuid' }))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ValidationFailedException);
    expect((refusal as ValidationFailedException).fields).toEqual(['organizationId']);
    expect(resolver.lookups).toEqual([]);
  });

  it('refuses a role that lacks the permission with ForbiddenError', async () => {
    const { guard } = setup();

    await expect(
      guard.canActivate(contextOf(BoardManageRoutes, { boardId: BOARD_ID })),
    ).rejects.toThrow(ForbiddenError);
  });

  it('refuses a board that does not exist exactly like one that is off limits', async () => {
    const { guard } = setup();
    const missingBoardId = '33333333-3333-4333-8333-333333333333';

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { boardId: missingBoardId })),
    ).rejects.toThrow(ForbiddenError);
  });

  it('refuses a request without a principal as unauthenticated, before any lookup', async () => {
    const { guard, resolver } = setup();

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { boardId: BOARD_ID }, null)),
    ).rejects.toThrow(InvalidSessionError);

    expect(resolver.lookups).toEqual([]);
  });

  it('answers a malformed id with the validation error of the route, without a lookup', async () => {
    const { guard, resolver } = setup();

    const refusal = await guard
      .canActivate(contextOf(CardWriteRoutes, { boardId: "1' OR '1'='1" }))
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ValidationFailedException);
    expect((refusal as ValidationFailedException).fields).toEqual(['boardId']);
    expect(resolver.lookups).toEqual([]);
  });

  it('fails loudly for a route that requires a permission but names no resource', async () => {
    const { guard, resolver } = setup();

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { cardId: BOARD_ID })),
    ).rejects.toThrow(PermissionRouteConfigurationError);

    expect(resolver.lookups).toEqual([]);
  });

  it('fails loudly for a route that names two resources, instead of picking one', async () => {
    const { guard } = setup();

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { projectId: PROJECT_ID, boardId: BOARD_ID })),
    ).rejects.toThrow(PermissionRouteConfigurationError);
  });

  it('propagates a resolver failure instead of allowing', async () => {
    const { guard, resolver } = setup();
    resolver.findMemberPermissions = () => Promise.reject(new Error('database down'));

    await expect(
      guard.canActivate(contextOf(CardWriteRoutes, { boardId: BOARD_ID })),
    ).rejects.toThrow('database down');
  });
});
