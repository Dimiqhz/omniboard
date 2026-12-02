import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';
import {
  PERMISSIONS,
  roleListSchema,
  roleNameAvailabilitySchema,
  roleSchema,
  type Permission,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import {
  membersPath,
  rolesPath,
  seedMember,
  seedRole,
  uniqueRoleName,
} from './support/access-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { seedWorkspace, type TestWorkspace } from './support/workspace-fixtures.js';

const HTTP_OK = 200;
const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_TOO_MANY_REQUESTS = 429;

const EDITOR: readonly Permission[] = ['board:view', 'board:update'];

describe('roles of an organization (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;

  beforeAll(async () => {
    api = await createApiTestApp();
    workspace = await seedWorkspace(api);
  });

  afterAll(async () => {
    await api.app.close();
  });

  function createRole(body: unknown, who = workspace.owner) {
    return who.http.post(rolesPath(workspace.organizationId)).send(body as object);
  }

  describe('creating', () => {
    it('stores the role and answers 201 with it', async () => {
      const name = uniqueRoleName();

      const response = await createRole({ name, permissions: EDITOR });

      expect(response.status).toBe(HTTP_CREATED);
      expect(roleSchema.parse(response.body)).toMatchObject({
        name,
        permissions: EDITOR,
        memberCount: 0,
      });
      const row = await api.prisma.organizationRole.findUnique({
        where: { id: roleSchema.parse(response.body).id },
      });
      expect(row?.organizationId).toBe(workspace.organizationId);
    });

    it('accepts a role without permissions: a member that may do nothing', async () => {
      const response = await createRole({ name: uniqueRoleName('Пустая'), permissions: [] });

      expect(response.status).toBe(HTTP_CREATED);
    });

    it.each([
      ['create without view', ['board:create']],
      ['update without view', ['canvas:update', 'board:view']],
      ['delete of a section whose view is only in another section', ['chat:delete', 'users:view']],
    ] as const)(
      'refuses %s with 400 PERMISSION_DEPENDENCY, and stores nothing',
      async (_label, permissions) => {
        const name = uniqueRoleName();

        const response = await createRole({ name, permissions });

        expect(response.status).toBe(HTTP_BAD_REQUEST);
        expect(errorCodeOf(response.body)).toBe('PERMISSION_DEPENDENCY');
        expect(
          await api.prisma.organizationRole.count({
            where: { organizationId: workspace.organizationId, name },
          }),
        ).toBe(0);
      },
    );

    it('refuses a name that is taken, also in another case and with other spacing', async () => {
      const name = uniqueRoleName('Аналитик');
      await createRole({ name, permissions: EDITOR });

      const sameCase = await createRole({ name, permissions: EDITOR });
      const otherCase = await createRole({
        name: `  ${name.toUpperCase()}  `,
        permissions: EDITOR,
      });

      expect(sameCase.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(sameCase.body)).toBe('ROLE_NAME_TAKEN');
      expect(otherCase.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(otherCase.body)).toBe('ROLE_NAME_TAKEN');
    });

    it('lets two organizations use the same name', async () => {
      const name = uniqueRoleName('Общая');
      const other = await seedWorkspace(api);
      await createRole({ name, permissions: EDITOR });

      const response = await other.owner.http
        .post(rolesPath(other.organizationId))
        .send({ name, permissions: EDITOR });

      expect(response.status).toBe(HTTP_CREATED);
    });

    it('lets exactly one of two parallel creations of a name win', async () => {
      const name = uniqueRoleName('Гонка');

      const responses = await Promise.all([
        createRole({ name, permissions: EDITOR }),
        createRole({ name, permissions: EDITOR }),
      ]);

      expect(responses.map((response) => response.status).sort()).toEqual([
        HTTP_CREATED,
        HTTP_CONFLICT,
      ]);
    });

    it.each([
      ['an unknown permission, also an old key', { name: 'Роль', permissions: ['board:manage'] }],
      ['a duplicate permission', { name: 'Роль', permissions: ['board:view', 'board:view'] }],
      ['an empty name', { name: '  ', permissions: [] }],
      ['a name of 61 characters', { name: 'я'.repeat(61), permissions: [] }],
      ['a NUL in the name', { name: 'a\u0000b', permissions: [] }],
      ['an extra field', { name: 'Роль', permissions: [], organizationId: randomUUID() }],
      ['a body that is not an object', 'роль'],
    ])('refuses %s with 400 VALIDATION_FAILED', async (_label, body) => {
      const response = await createRole(body);

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('does not take the organization from the body: the path decides', async () => {
      const other = await seedWorkspace(api);

      const response = await createRole({
        name: uniqueRoleName(),
        permissions: [],
        organizationId: other.organizationId,
      });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });
  });

  describe('reading', () => {
    it('lists the roles with the number of members that hold each', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Аналитик', ['board:view']);
      await seedMember(api, own, { role: 'member', customRoleId: roleId });
      await seedMember(api, own, { role: 'viewer', customRoleId: roleId });
      await seedRole(api, own.organizationId, 'Бухгалтер', ['billing:view']);

      const response = await own.owner.http.get(rolesPath(own.organizationId));

      expect(response.status).toBe(HTTP_OK);
      const roles = roleListSchema.parse(response.body).items;
      expect(roles.map((role) => [role.name, role.memberCount])).toEqual([
        ['Аналитик', 2],
        ['Бухгалтер', 0],
      ]);
    });

    it('does not show the roles of another organization', async () => {
      const own = await seedWorkspace(api);
      const other = await seedWorkspace(api);
      await seedRole(api, other.organizationId, 'Чужая', ['board:view']);

      const response = await own.owner.http.get(rolesPath(own.organizationId));

      expect(roleListSchema.parse(response.body).items).toEqual([]);
    });

    it('is not for a member without users:view', async () => {
      const member = await workspace.addMember('member');

      const response = await member.http.get(rolesPath(workspace.organizationId));

      expect(response.status).toBe(HTTP_FORBIDDEN);
    });
  });

  describe('the name check', () => {
    const check = (name: string, extra = '') =>
      workspace.owner.http.get(
        `${rolesPath(workspace.organizationId, '/name-available')}?name=${encodeURIComponent(name)}${extra}`,
      );

    it('says a name is free until a role takes it, and ignores case and spacing', async () => {
      const name = uniqueRoleName('Проверка');
      expect(roleNameAvailabilitySchema.parse((await check(name)).body)).toEqual({
        isAvailable: true,
      });

      await createRole({ name, permissions: [] });

      expect(roleNameAvailabilitySchema.parse((await check(name)).body).isAvailable).toBe(false);
      expect(
        roleNameAvailabilitySchema.parse((await check(`  ${name.toUpperCase()}`)).body).isAvailable,
      ).toBe(false);
    });

    it('lets a role keep its own name when it is excluded', async () => {
      const name = uniqueRoleName('Своя');
      const roleId = roleSchema.parse((await createRole({ name, permissions: [] })).body).id;

      const response = await check(name, `&exceptRoleId=${roleId}`);

      expect(roleNameAvailabilitySchema.parse(response.body).isAvailable).toBe(true);
    });

    it('refuses a missing name with 400', async () => {
      const response = await workspace.owner.http.get(
        rolesPath(workspace.organizationId, '/name-available'),
      );

      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });

    it('does not tell another organization which names are taken', async () => {
      const name = uniqueRoleName('Тайна');
      await createRole({ name, permissions: [] });
      const other = await seedWorkspace(api);

      const foreign = await other.owner.http.get(
        `${rolesPath(workspace.organizationId, '/name-available')}?name=${encodeURIComponent(name)}`,
      );
      const own = await other.owner.http.get(
        `${rolesPath(other.organizationId, '/name-available')}?name=${encodeURIComponent(name)}`,
      );

      expect(foreign.status).toBe(HTTP_FORBIDDEN);
      expect(roleNameAvailabilitySchema.parse(own.body).isAvailable).toBe(true);
    });
  });

  describe('changing', () => {
    async function newRole(permissions: readonly Permission[] = EDITOR) {
      const response = await createRole({ name: uniqueRoleName(), permissions });
      return roleSchema.parse(response.body);
    }

    it('renames a role and changes its permissions', async () => {
      const role = await newRole();
      const name = uniqueRoleName('Новая');

      const response = await workspace.owner.http
        .patch(rolesPath(workspace.organizationId, `/${role.id}`))
        .send({ name, permissions: ['board:view'] });

      expect(response.status).toBe(HTTP_OK);
      expect(roleSchema.parse(response.body)).toMatchObject({
        id: role.id,
        name,
        permissions: ['board:view'],
      });
    });

    it('refuses permissions without their view, with 400 PERMISSION_DEPENDENCY, and keeps the role', async () => {
      const role = await newRole();

      const response = await workspace.owner.http
        .patch(rolesPath(workspace.organizationId, `/${role.id}`))
        .send({ permissions: ['chat:update'] });

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(errorCodeOf(response.body)).toBe('PERMISSION_DEPENDENCY');
      const row = await api.prisma.organizationRole.findUnique({ where: { id: role.id } });
      expect(row?.permissions).toEqual([...EDITOR]);
    });

    it('refuses the name of another role with 409 ROLE_NAME_TAKEN', async () => {
      const first = await newRole();
      const second = await newRole();

      const response = await workspace.owner.http
        .patch(rolesPath(workspace.organizationId, `/${second.id}`))
        .send({ name: first.name.toLowerCase() });

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(response.body)).toBe('ROLE_NAME_TAKEN');
    });

    it('does not find a role of another organization', async () => {
      const other = await seedWorkspace(api);
      const foreignId = await seedRole(api, other.organizationId, 'Чужая', ['board:view']);

      const response = await workspace.owner.http
        .patch(rolesPath(workspace.organizationId, `/${foreignId}`))
        .send({ name: 'Моя теперь' });

      expect(response.status).toBe(HTTP_NOT_FOUND);
      const row = await api.prisma.organizationRole.findUnique({ where: { id: foreignId } });
      expect(row?.name).toBe('Чужая');
    });

    it('refuses an empty body', async () => {
      const role = await newRole();

      const response = await workspace.owner.http
        .patch(rolesPath(workspace.organizationId, `/${role.id}`))
        .send({});

      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });
  });

  describe('deleting', () => {
    it('deletes a role nobody holds', async () => {
      const role = roleSchema.parse(
        (await createRole({ name: uniqueRoleName(), permissions: [] })).body,
      );

      const response = await workspace.owner.http.delete(
        rolesPath(workspace.organizationId, `/${role.id}`),
      );

      expect(response.status).toBe(HTTP_NO_CONTENT);
      expect(await api.prisma.organizationRole.count({ where: { id: role.id } })).toBe(0);
    });

    it('refuses a role a member holds with 409 ROLE_IN_USE, and the member keeps it', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Занятая', ['board:view']);
      const holder = await seedMember(api, own, { role: 'member', customRoleId: roleId });

      const response = await own.owner.http.delete(rolesPath(own.organizationId, `/${roleId}`));

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(response.body)).toBe('ROLE_IN_USE');
      const membership = await api.prisma.membership.findUnique({
        where: {
          organizationId_userId: { organizationId: own.organizationId, userId: holder.userId },
        },
      });
      expect(membership?.customRoleId).toBe(roleId);
    });

    it('is refused by the database too, when the application is bypassed', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Занятая', ['board:view']);
      await seedMember(api, own, { role: 'member', customRoleId: roleId });

      await expect(api.prisma.organizationRole.delete({ where: { id: roleId } })).rejects.toThrow();
    });

    it('does not find a role of another organization', async () => {
      const other = await seedWorkspace(api);
      const foreignId = await seedRole(api, other.organizationId, 'Чужая', ['board:view']);

      const response = await workspace.owner.http.delete(
        rolesPath(workspace.organizationId, `/${foreignId}`),
      );

      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(await api.prisma.organizationRole.count({ where: { id: foreignId } })).toBe(1);
    });
  });

  describe('who may', () => {
    it('refuses a member without users:create, users:update or users:delete', async () => {
      const member = await workspace.addMember('member');
      const roleId = await seedRole(api, workspace.organizationId, uniqueRoleName(), []);
      const path = rolesPath(workspace.organizationId);

      const created = await member.http
        .post(path)
        .send({ name: uniqueRoleName(), permissions: [] });
      const updated = await member.http.patch(`${path}/${roleId}`).send({ name: 'X' });
      const deleted = await member.http.delete(`${path}/${roleId}`);

      expect([created.status, updated.status, deleted.status]).toEqual([
        HTTP_FORBIDDEN,
        HTTP_FORBIDDEN,
        HTTP_FORBIDDEN,
      ]);
      expect(await api.prisma.organizationRole.count({ where: { id: roleId } })).toBe(1);
    });

    it('refuses an outsider on every route, with the same answer as for a missing organization', async () => {
      const outsider = (await seedWorkspace(api)).owner;
      const roleId = await seedRole(api, workspace.organizationId, uniqueRoleName(), []);
      const calls = (organizationId: string) => [
        outsider.http.get(rolesPath(organizationId)),
        outsider.http.get(`${rolesPath(organizationId, '/name-available')}?name=x`),
        outsider.http.post(rolesPath(organizationId)).send({ name: 'x', permissions: [] }),
        outsider.http.patch(rolesPath(organizationId, `/${roleId}`)).send({ name: 'x' }),
        outsider.http.delete(rolesPath(organizationId, `/${roleId}`)),
      ];

      const foreign = await Promise.all(calls(workspace.organizationId));
      const missing = await Promise.all(calls(randomUUID()));

      expect(foreign.map((response) => response.status)).toEqual(Array(5).fill(HTTP_FORBIDDEN));
      expect(foreign.map((response) => response.body as unknown)).toEqual(
        missing.map((response) => response.body as unknown),
      );
      expect(await api.prisma.organizationRole.count({ where: { id: roleId } })).toBe(1);
    });

    it('does not let a member with users:create hand out permissions they lack', async () => {
      const own = await seedWorkspace(api);
      const managerRole = await seedRole(api, own.organizationId, 'Менеджер', [
        'board:view',
        'users:view',
        'users:create',
      ]);
      const manager = await seedMember(api, own, { role: 'member', customRoleId: managerRole });

      const wide = await manager.http
        .post(rolesPath(own.organizationId))
        .send({ name: 'Финансы', permissions: ['billing:view'] });
      const narrow = await manager.http
        .post(rolesPath(own.organizationId))
        .send({ name: 'Читатель', permissions: ['board:view'] });

      expect(wide.status).toBe(HTTP_FORBIDDEN);
      expect(narrow.status).toBe(HTTP_CREATED);
    });
  });

  describe('a change of a role reaches the members at once', () => {
    it('takes the rights away from the next request of a holder, with the same token', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Кадры', ['board:view', 'users:view']);
      const holder = await seedMember(api, own, { role: 'member', customRoleId: roleId });
      const list = () => holder.http.get(membersPath(own.organizationId));
      expect((await list()).status).toBe(HTTP_OK);

      const response = await own.owner.http
        .patch(rolesPath(own.organizationId, `/${roleId}`))
        .send({ permissions: ['board:view'] });

      expect(response.status).toBe(HTTP_OK);
      expect((await list()).status).toBe(HTTP_FORBIDDEN);
    });
  });

  describe('the database holds the line too', () => {
    it('refuses a permission outside the matrix', async () => {
      const own = await seedWorkspace(api);

      await expect(
        api.prisma.organizationRole.create({
          data: {
            organizationId: own.organizationId,
            name: 'Старая',
            nameNormalized: 'старая',
            permissions: ['board:manage'],
          },
        }),
      ).rejects.toThrow();
    });

    it('lists every permission of the matrix in the CHECK constraint', async () => {
      const rows = await api.prisma.$queryRaw<{ definition: string }[]>`
        SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
        WHERE conname = 'organization_roles_permissions_check'`;

      const definition = rows[0]?.definition ?? '';
      for (const permission of PERMISSIONS) expect(definition).toContain(`'${permission}'`);
      expect(definition.match(/'[a-z]+:[a-z]+'/g)).toHaveLength(PERMISSIONS.length);
    });

    it('refuses a custom role of another organization on a membership', async () => {
      const own = await seedWorkspace(api);
      const other = await seedWorkspace(api);
      const foreignRoleId = await seedRole(api, other.organizationId, 'Чужая', []);
      const member = await own.addMember('member');

      await expect(
        api.prisma.membership.update({
          where: {
            organizationId_userId: { organizationId: own.organizationId, userId: member.userId },
          },
          data: { customRoleId: foreignRoleId },
        }),
      ).rejects.toThrow();
    });

    it('refuses a custom role on an admin', async () => {
      const own = await seedWorkspace(api);
      const roleId = await seedRole(api, own.organizationId, 'Роль', []);
      const admin = await own.addMember('admin');

      await expect(
        api.prisma.membership.update({
          where: {
            organizationId_userId: { organizationId: own.organizationId, userId: admin.userId },
          },
          data: { customRoleId: roleId },
        }),
      ).rejects.toThrow();
    });
  });
});

describe('the rate limit of the role-name check (e2e)', () => {
  const LIMIT = 3;
  const address = '192.0.2.77';
  let api: ApiTestApp;
  let redis: Redis;

  beforeAll(async () => {
    api = await createApiTestApp({
      env: {
        TRUST_PROXY: '1',
        LOGIN_LIMIT_PER_IP: String(LIMIT),
        LOGIN_LIMIT_WINDOW_SECONDS: '60',
      },
    });
    redis = api.app.get<Redis>(REDIS_CLIENT);
  });

  afterAll(async () => {
    const keys = await redis.keys(`ratelimit:*:${address}`);
    if (keys.length > 0) await redis.del(...keys);
    await api.app.close();
  });

  it('answers 429 RATE_LIMITED with Retry-After on the call after the limit', async () => {
    const own = await seedWorkspace(api);
    const check = () =>
      own.owner.http
        .get(`${rolesPath(own.organizationId, '/name-available')}?name=x`)
        .set('X-Forwarded-For', address);

    const within = await Promise.all(Array.from({ length: LIMIT }, () => check()));
    const over = await check();

    expect(within.map((response) => response.status)).toEqual(Array(LIMIT).fill(HTTP_OK));
    expect(over.status).toBe(HTTP_TOO_MANY_REQUESTS);
    expect(errorCodeOf(over.body)).toBe('RATE_LIMITED');
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
  });
});
