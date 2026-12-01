import {
  MEMBERSHIP_ROLES,
  PERMISSIONS,
  type MembershipRole,
  type Permission,
} from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InMemoryResourceScopeResolver } from '../testing/in-memory-resource-scope-resolver.fake.js';
import { AuthorizeAction } from './authorize-action.js';
import type { ResourceRef } from './resource-ref.js';

const ORG_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ORG_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PRINCIPAL = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const BOARD_A: ResourceRef = { kind: 'board', id: '11111111-1111-4111-8111-111111111111' };
const PROJECT_A: ResourceRef = { kind: 'project', id: '22222222-2222-4222-8222-222222222222' };
const BOARD_B: ResourceRef = { kind: 'board', id: '33333333-3333-4333-8333-333333333333' };
const CHANNEL_A: ResourceRef = { kind: 'channel', id: '55555555-5555-4555-8555-555555555555' };
const DIRECT_A: ResourceRef = { kind: 'channel', id: '66666666-6666-4666-8666-666666666666' };
const PEER = '7c1d9e20-4b83-4a56-9d07-1e8f3a6b2c45';

const EXPECTED: Record<MembershipRole, Record<Permission, boolean>> = {
  owner: {
    'board:read': true,
    'board:manage': true,
    'card:write': true,
    'chat:read': true,
    'chat:write': true,
    'channel:manage': true,
  },
  admin: {
    'board:read': true,
    'board:manage': true,
    'card:write': true,
    'chat:read': true,
    'chat:write': true,
    'channel:manage': true,
  },
  member: {
    'board:read': true,
    'board:manage': false,
    'card:write': true,
    'chat:read': true,
    'chat:write': true,
    'channel:manage': false,
  },
  viewer: {
    'board:read': true,
    'board:manage': false,
    'card:write': false,
    'chat:read': true,
    'chat:write': false,
    'channel:manage': false,
  },
};

function setup(role?: MembershipRole) {
  const resolver = new InMemoryResourceScopeResolver();
  resolver.addResource(BOARD_A, ORG_A);
  resolver.addResource(PROJECT_A, ORG_A);
  resolver.addResource(CHANNEL_A, ORG_A);
  resolver.addResource(DIRECT_A, ORG_A, [PEER]);
  resolver.addResource(BOARD_B, ORG_B);
  if (role !== undefined) resolver.addMembership(ORG_A, PRINCIPAL, role);
  return { resolver, authorize: new AuthorizeAction(resolver) };
}

describe('AuthorizeAction', () => {
  describe('role matrix on a board and on a project of the own organization', () => {
    for (const role of MEMBERSHIP_ROLES) {
      for (const permission of PERMISSIONS) {
        const isAllowed = EXPECTED[role][permission];
        for (const resource of [BOARD_A, PROJECT_A, CHANNEL_A]) {
          it(`${role} ${isAllowed ? 'may' : 'may not'} ${permission} on a ${resource.kind}`, async () => {
            const { authorize } = setup(role);

            const outcome = authorize.execute(PRINCIPAL, resource, permission);

            if (isAllowed) await expect(outcome).resolves.toBeUndefined();
            else await expect(outcome).rejects.toThrow(ForbiddenError);
          });
        }
      }
    }
  });

  it('covers every role and permission in the expected matrix', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual([...MEMBERSHIP_ROLES].sort());
    for (const role of MEMBERSHIP_ROLES) {
      expect(Object.keys(EXPECTED[role]).sort()).toEqual([...PERMISSIONS].sort());
    }
  });

  it.each(PERMISSIONS)('denies a member of another organization %s', async (permission) => {
    const { authorize } = setup('owner');

    await expect(authorize.execute(PRINCIPAL, BOARD_B, permission)).rejects.toThrow(ForbiddenError);
  });

  it('denies a principal without any membership', async () => {
    const { authorize } = setup();

    await expect(authorize.execute(PRINCIPAL, BOARD_A, 'board:read')).rejects.toThrow(
      ForbiddenError,
    );
  });

  describe('a resource that does not exist looks the same as one that is off limits', () => {
    it('gives the same error and message', async () => {
      const { authorize } = setup('owner');
      const missing: ResourceRef = { kind: 'board', id: '44444444-4444-4444-8444-444444444444' };

      const absent = await authorize
        .execute(PRINCIPAL, missing, 'board:read')
        .catch((error: unknown) => error);
      const foreign = await authorize
        .execute(PRINCIPAL, BOARD_B, 'board:read')
        .catch((error: unknown) => error);

      expect(absent).toBeInstanceOf(ForbiddenError);
      expect(foreign).toBeInstanceOf(ForbiddenError);
      expect((absent as ForbiddenError).message).toBe((foreign as ForbiddenError).message);
      expect((absent as ForbiddenError).code).toBe((foreign as ForbiddenError).code);
    });

    it('treats a project id as no board and a board id as no project', async () => {
      const { authorize } = setup('owner');

      await expect(
        authorize.execute(PRINCIPAL, { kind: 'board', id: PROJECT_A.id }, 'board:read'),
      ).rejects.toThrow(ForbiddenError);
      await expect(
        authorize.execute(PRINCIPAL, { kind: 'project', id: BOARD_A.id }, 'board:read'),
      ).rejects.toThrow(ForbiddenError);
    });
  });

  describe('a malformed resource id', () => {
    it.each(['', 'not-a-uuid', "1' OR '1'='1", `${BOARD_A.id}x`, ' ' + BOARD_A.id])(
      'is denied without asking the resolver: %j',
      async (id) => {
        const { authorize, resolver } = setup('owner');

        await expect(
          authorize.execute(PRINCIPAL, { kind: 'board', id }, 'board:read'),
        ).rejects.toThrow(ForbiddenError);

        expect(resolver.lookups).toEqual([]);
      },
    );

    it('lets an upper-case UUID reach the resolver, which finds nothing under that spelling', async () => {
      const { authorize, resolver } = setup('owner');
      const lowerCase: ResourceRef = { kind: 'board', id: 'abcdefab-abcd-4bcd-8bcd-abcdefabcdef' };
      resolver.addResource(lowerCase, ORG_A);
      const resource: ResourceRef = { kind: 'board', id: lowerCase.id.toUpperCase() };

      await expect(authorize.execute(PRINCIPAL, resource, 'board:read')).rejects.toThrow(
        ForbiddenError,
      );

      expect(resolver.lookups).toEqual([{ principalId: PRINCIPAL, resource }]);
    });
  });

  it('asks the resolver about this principal and this resource only', async () => {
    const { authorize, resolver } = setup('viewer');

    await authorize.execute(PRINCIPAL, BOARD_A, 'board:read');

    expect(resolver.lookups).toEqual([{ principalId: PRINCIPAL, resource: BOARD_A }]);
  });

  it('propagates a resolver failure instead of allowing', async () => {
    const { authorize, resolver } = setup('owner');
    resolver.findMemberRole = () => Promise.reject(new Error('database down'));

    await expect(authorize.execute(PRINCIPAL, BOARD_A, 'board:read')).rejects.toThrow(
      'database down',
    );
  });

  describe('a direct channel', () => {
    it('is closed to an organization member who is not one of the pair', async () => {
      const { authorize } = setup('owner');

      await expect(authorize.execute(PRINCIPAL, DIRECT_A, 'chat:read')).rejects.toThrow(
        ForbiddenError,
      );
    });

    it('is open to a member of the pair with the role of the organization', async () => {
      const { resolver, authorize } = setup('member');
      resolver.addResource(DIRECT_A, ORG_A, [PEER, PRINCIPAL]);

      await expect(authorize.execute(PRINCIPAL, DIRECT_A, 'chat:write')).resolves.toBeUndefined();
      await expect(authorize.execute(PRINCIPAL, DIRECT_A, 'channel:manage')).rejects.toThrow(
        ForbiddenError,
      );
    });
  });
});
