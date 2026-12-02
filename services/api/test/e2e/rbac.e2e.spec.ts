import { randomUUID } from 'node:crypto';
import {
  MEMBERSHIP_ROLES,
  PERMISSIONS,
  apiErrorBodySchema,
  boardViewSchema,
} from '@omniboard/contracts';
import type { MembershipRole, Permission } from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ACCESS_TOKEN_ISSUER,
  type AccessTokenIssuer,
} from '../../src/application/auth/access-token-issuer.port.js';
import { ACCESS_TOKEN_TTL_SECONDS } from '../../src/application/auth/session-lifetimes.js';
import { JoseAccessTokens } from '../../src/infrastructure/auth/jose-access-tokens.js';
import { errorCodeOf } from './support/error-code.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import {
  agentWithToken,
  seedWorkspace,
  type TestAgent,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const MILLISECONDS_PER_HOUR = 3_600_000;
const SECONDS_PER_HOUR = 3600;

interface Fixture {
  readonly projectId: string;
  readonly boardId: string;
  readonly columnId: string;
  readonly emptyColumnId: string;
  readonly cardId: string;
  readonly cardVersion: number;
}

interface Operation {
  readonly name: string;
  readonly permission: Permission;
  readonly okStatus: number;
  readonly send: (http: TestAgent, fixture: Fixture) => request.Test;
}

/**
 * Every route of the kanban controllers, with the status returned to a caller allowed to use it.
 */
const OPERATIONS: readonly Operation[] = [
  {
    name: 'POST /projects/:projectId/boards',
    permission: 'board:create',
    okStatus: 201,
    send: (http, fx) => http.post(`/projects/${fx.projectId}/boards`).send({ name: 'Новая' }),
  },
  {
    name: 'GET /boards/:boardId',
    permission: 'board:view',
    okStatus: 200,
    send: (http, fx) => http.get(`/boards/${fx.boardId}`),
  },
  {
    name: 'PATCH /boards/:boardId',
    permission: 'board:update',
    okStatus: 200,
    send: (http, fx) => http.patch(`/boards/${fx.boardId}`).send({ name: 'Переименована' }),
  },
  {
    name: 'DELETE /boards/:boardId',
    permission: 'board:delete',
    okStatus: 204,
    send: (http, fx) => http.delete(`/boards/${fx.boardId}`),
  },
  {
    name: 'POST /boards/:boardId/columns',
    permission: 'board:create',
    okStatus: 201,
    send: (http, fx) =>
      http.post(`/boards/${fx.boardId}/columns`).send({ name: 'Новая', wipLimit: null }),
  },
  {
    name: 'PATCH /boards/:boardId/columns/:columnId',
    permission: 'board:update',
    okStatus: 200,
    send: (http, fx) =>
      http.patch(`/boards/${fx.boardId}/columns/${fx.columnId}`).send({ name: 'Другая' }),
  },
  {
    name: 'DELETE /boards/:boardId/columns/:columnId',
    permission: 'board:delete',
    okStatus: 204,
    send: (http, fx) => http.delete(`/boards/${fx.boardId}/columns/${fx.emptyColumnId}`),
  },
  {
    name: 'POST /boards/:boardId/cards',
    permission: 'board:update',
    okStatus: 201,
    send: (http, fx) =>
      http
        .post(`/boards/${fx.boardId}/cards`)
        .send({ columnId: fx.columnId, title: 'Новая', description: '' }),
  },
  {
    name: 'GET /boards/:boardId/cards/:cardId',
    permission: 'board:view',
    okStatus: 200,
    send: (http, fx) => http.get(`/boards/${fx.boardId}/cards/${fx.cardId}`),
  },
  {
    name: 'PATCH /boards/:boardId/cards/:cardId',
    permission: 'board:update',
    okStatus: 200,
    send: (http, fx) =>
      http
        .patch(`/boards/${fx.boardId}/cards/${fx.cardId}`)
        .send({ title: 'Другое', expectedVersion: fx.cardVersion }),
  },
  {
    name: 'POST /boards/:boardId/cards/:cardId/move',
    permission: 'board:update',
    okStatus: 200,
    send: (http, fx) =>
      http
        .post(`/boards/${fx.boardId}/cards/${fx.cardId}/move`)
        .send({ toColumnId: fx.emptyColumnId, expectedVersion: fx.cardVersion }),
  },
  {
    name: 'DELETE /boards/:boardId/cards/:cardId',
    permission: 'board:update',
    okStatus: 204,
    send: (http, fx) => http.delete(`/boards/${fx.boardId}/cards/${fx.cardId}`),
  },
  {
    name: 'GET /boards/:boardId/cards/:cardId/events',
    permission: 'board:view',
    okStatus: 200,
    send: (http, fx) => http.get(`/boards/${fx.boardId}/cards/${fx.cardId}/events`),
  },
];

const ALLOWED: Readonly<Record<MembershipRole, readonly Permission[]>> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  member: [
    'board:view',
    'board:update',
    'canvas:view',
    'canvas:update',
    'chat:view',
    'chat:update',
  ],
  viewer: ['board:view', 'canvas:view', 'chat:view'],
};

describe('RBAC on the kanban REST routes (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  let outsider: TestMember;
  const membersByRole = new Map<MembershipRole, TestMember>();

  /** Creates, as the owner, a board with one column holding a card and one empty column. */
  async function newFixture(): Promise<Fixture> {
    const { http } = workspace.owner;
    const board = await createBoard(http, workspace.projectId);
    const column = await createColumn(http, board.id, { name: 'Работа' });
    const emptyColumn = await createColumn(http, board.id, { name: 'Пустая' });
    const card = await createCard(http, board.id, column.id);
    return {
      projectId: workspace.projectId,
      boardId: board.id,
      columnId: column.id,
      emptyColumnId: emptyColumn.id,
      cardId: card.id,
      cardVersion: card.version,
    };
  }

  async function readBoard(fixture: Fixture) {
    const response = await workspace.owner.http.get(`/boards/${fixture.boardId}`);
    expect(response.status).toBe(200);
    return boardViewSchema.parse(response.body);
  }

  beforeAll(async () => {
    api = await createApiTestApp();
    workspace = await seedWorkspace(api);
    outsider = (await seedWorkspace(api)).owner;
    for (const role of MEMBERSHIP_ROLES) {
      membersByRole.set(role, await workspace.addMember(role));
    }
  });

  afterAll(async () => {
    await api.app.close();
  });

  function member(role: MembershipRole): TestMember {
    const found = membersByRole.get(role);
    if (found === undefined) throw new Error(`No ${role} was seeded.`);
    return found;
  }

  describe.each(MEMBERSHIP_ROLES)('as %s', (role) => {
    it.each(OPERATIONS)('$name', async (operation) => {
      const fixture = await newFixture();
      const before = await readBoard(fixture);
      const isAllowed = ALLOWED[role].includes(operation.permission);

      const response = await operation.send(member(role).http, fixture);

      if (isAllowed) {
        expect(response.status).toBe(operation.okStatus);
        return;
      }
      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      expect(await readBoard(fixture)).toEqual(before);
    });
  });

  describe('a member of another organization', () => {
    it.each(OPERATIONS)('$name answers 403 and changes nothing', async (operation) => {
      const fixture = await newFixture();
      const before = await readBoard(fixture);

      const response = await operation.send(outsider.http, fixture);

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      expect(await readBoard(fixture)).toEqual(before);
    });

    it('gets the same answer for a board of another organization as for one that does not exist', async () => {
      const fixture = await newFixture();

      const foreign = await outsider.http.get(`/boards/${fixture.boardId}`);
      const missing = await outsider.http.get(`/boards/${randomUUID()}`);

      expect(foreign.status).toBe(403);
      expect(missing.status).toBe(403);
      expect(foreign.body).toEqual(missing.body);
    });
  });

  describe('without a valid access token', () => {
    it.each(OPERATIONS)('$name answers 401 and changes nothing', async (operation) => {
      const fixture = await newFixture();
      const before = await readBoard(fixture);

      const response = await operation.send(request.agent(api.server), fixture);

      expect(response.status).toBe(401);
      expect(errorCodeOf(response.body)).toBe('INVALID_SESSION');
      expect(await readBoard(fixture)).toEqual(before);
    });

    async function tokenOf(kind: 'expired' | 'foreign-secret' | 'garbage'): Promise<string> {
      const userId = workspace.owner.userId;
      const issuedAt = new Date(Date.now() - MILLISECONDS_PER_HOUR);
      if (kind === 'garbage') return 'not.a.jwt';
      if (kind === 'expired') {
        return api.app
          .get<AccessTokenIssuer>(ACCESS_TOKEN_ISSUER)
          .issue({ userId, issuedAt, ttlSeconds: SECONDS_PER_HOUR / 4 });
      }
      const foreignIssuer = new JoseAccessTokens(
        { secret: 'a-secret-the-api-does-not-know-0123456789', origin: api.config.apiPublicOrigin },
        { now: () => new Date() },
      );
      return foreignIssuer.issue({
        userId,
        issuedAt: new Date(),
        ttlSeconds: ACCESS_TOKEN_TTL_SECONDS,
      });
    }

    it.each(['expired', 'foreign-secret', 'garbage'] as const)(
      'refuses a %s token with 401',
      async (kind) => {
        const fixture = await newFixture();

        const response = await agentWithToken(api, await tokenOf(kind)).get(
          `/boards/${fixture.boardId}`,
        );

        expect(response.status).toBe(401);
      },
    );

    it('refuses a refresh cookie or a query-string token in place of the header', async () => {
      const fixture = await newFixture();

      const byQuery = await request(api.server).get(
        `/boards/${fixture.boardId}?access_token=${workspace.owner.accessToken}`,
      );
      const byCookie = await request(api.server)
        .get(`/boards/${fixture.boardId}`)
        .set('Cookie', `ob_refresh=${workspace.owner.accessToken}`);

      expect(byQuery.status).toBe(401);
      expect(byCookie.status).toBe(401);
    });
  });

  describe('a malformed id', () => {
    it('is a 400 for an authenticated caller and a 401 for an anonymous one', async () => {
      const authenticated = await workspace.owner.http.get('/boards/not-a-uuid');
      const anonymous = await request(api.server).get('/boards/not-a-uuid');

      expect(authenticated.status).toBe(400);
      expect(apiErrorBodySchema.parse(authenticated.body).error.code).toBe('VALIDATION_FAILED');
      expect(anonymous.status).toBe(401);
    });
  });

  describe('the role is read on every request', () => {
    it('applies a role change to the next request with the same token', async () => {
      const fixture = await newFixture();
      const viewer = await workspace.addMember('viewer');
      const create = () =>
        viewer.http
          .post(`/boards/${fixture.boardId}/cards`)
          .send({ columnId: fixture.columnId, title: 'Карточка', description: '' });

      expect((await create()).status).toBe(403);
      await api.prisma.membership.update({
        where: {
          organizationId_userId: {
            organizationId: workspace.organizationId,
            userId: viewer.userId,
          },
        },
        data: { role: 'member' },
      });

      expect((await create()).status).toBe(201);
    });

    it('refuses a user whose membership was removed, with a token that is still valid', async () => {
      const fixture = await newFixture();
      const removed = await workspace.addMember('member');
      await api.prisma.membership.delete({
        where: {
          organizationId_userId: {
            organizationId: workspace.organizationId,
            userId: removed.userId,
          },
        },
      });

      const response = await removed.http.get(`/boards/${fixture.boardId}`);

      expect(response.status).toBe(403);
    });
  });

  describe('a member with a custom role', () => {
    async function memberWithRole(permissions: readonly Permission[]): Promise<TestMember> {
      const holder = await workspace.addMember('member');
      const role = await api.prisma.organizationRole.create({
        data: {
          organizationId: workspace.organizationId,
          name: `Роль ${holder.userId}`,
          nameNormalized: `роль ${holder.userId}`,
          permissions: [...permissions],
        },
      });
      await api.prisma.membership.update({
        where: {
          organizationId_userId: {
            organizationId: workspace.organizationId,
            userId: holder.userId,
          },
        },
        data: { customRoleId: role.id },
      });
      return holder;
    }

    it.each(OPERATIONS)(
      '$name follows the permissions of the role, not of the system role',
      async (operation) => {
        const fixture = await newFixture();
        const holder = await memberWithRole(['board:view', 'board:create', 'board:delete']);
        const isAllowed = ['board:view', 'board:create', 'board:delete'].includes(
          operation.permission,
        );

        const response = await operation.send(holder.http, fixture);

        expect(response.status).toBe(isAllowed ? operation.okStatus : 403);
      },
    );

    it('gets nothing from a role without permissions', async () => {
      const fixture = await newFixture();
      const holder = await memberWithRole([]);

      const response = await holder.http.get(`/boards/${fixture.boardId}`);

      expect(response.status).toBe(403);
    });
  });

  describe('routes that stay public', () => {
    it('answers /health and the sign-in stylesheet without a token, and /auth/me with 401', async () => {
      expect((await request(api.server).get('/health')).status).toBe(200);
      expect((await request(api.server).get('/auth/login.css')).status).toBe(200);
      expect((await request(api.server).get('/auth/me')).status).toBe(401);
      expect((await request(api.server).post('/auth/logout-all')).status).toBe(401);
    });
  });
});
