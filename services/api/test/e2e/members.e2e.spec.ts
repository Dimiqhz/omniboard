import { randomUUID } from 'node:crypto';
import { memberPageSchema, memberSchema, MEMBER_LIST_MAX_LIMIT } from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { membersPath, seedMember, seedRole } from './support/access-fixtures.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

describe('members of an organization (e2e)', () => {
  let api: ApiTestApp;

  beforeAll(async () => {
    api = await createApiTestApp();
  });

  afterAll(async () => {
    await api.app.close();
  });

  async function roleInDb(workspace: TestWorkspace, userId: string): Promise<string | undefined> {
    const row = await api.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId: workspace.organizationId, userId } },
    });
    return row?.role;
  }

  describe('the list', () => {
    let workspace: TestWorkspace;
    let anna: TestMember & { email: string };

    const run = randomUUID().slice(0, 8);

    beforeAll(async () => {
      workspace = await seedWorkspace(api);
      anna = await seedMember(api, workspace, {
        role: 'admin',
        email: `anna.sokolova.${run}@example.com`,
        displayName: 'Анна Соколова',
      });
      await seedMember(api, workspace, {
        role: 'member',
        email: `boris.kuznetsov.${run}@example.com`,
        displayName: 'Борис Кузнецов',
      });
      await seedMember(api, workspace, {
        role: 'member',
        email: `viktor.lebedev.${run}@example.com`,
        displayName: 'Виктор Лебедев 100%',
      });
      await seedMember(api, workspace, {
        role: 'viewer',
        email: `galina.orlova.${run}@example.com`,
        displayName: 'Галина_Орлова',
      });
    });

    function list(query: string) {
      return workspace.owner.http.get(membersPath(workspace.organizationId) + query);
    }

    it('returns a page that matches the contract, with the owner among the members', async () => {
      const response = await list('');

      expect(response.status).toBe(HTTP_OK);
      const page = memberPageSchema.parse(response.body);
      expect(page).toMatchObject({ total: 5, page: 1 });
      expect(page.items.find((item) => item.userId === workspace.owner.userId)?.role).toBe('owner');
      expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|password_hash/);
    });

    it('sorts by name, ascending and descending', async () => {
      const asc = memberPageSchema.parse((await list('?sort=name&order=asc')).body);
      const desc = memberPageSchema.parse((await list('?sort=name&order=desc')).body);

      const names = asc.items.map((item) => item.displayName);
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'ru')));
      expect(desc.items.map((item) => item.displayName)).toEqual(names.toReversed());
    });

    it('sorts by email', async () => {
      const page = memberPageSchema.parse((await list('?sort=email&order=asc')).body);

      const emails = page.items.map((item) => item.email);
      expect(emails).toEqual([...emails].sort());
    });

    it('sorts by role in the order of the roles, owner first', async () => {
      const page = memberPageSchema.parse((await list('?sort=role&order=asc')).body);

      expect(page.items.map((item) => item.role)).toEqual([
        'owner',
        'admin',
        'member',
        'member',
        'viewer',
      ]);
    });

    it('sorts by the day of joining', async () => {
      const page = memberPageSchema.parse((await list('?sort=joinedAt&order=desc')).body);

      const times = page.items.map((item) => Date.parse(item.joinedAt));
      expect(times).toEqual([...times].sort((a, b) => b - a));
    });

    it('pages without repeating or losing a member', async () => {
      const first = memberPageSchema.parse((await list('?limit=2&page=1&sort=email')).body);
      const second = memberPageSchema.parse((await list('?limit=2&page=2&sort=email')).body);
      const third = memberPageSchema.parse((await list('?limit=2&page=3&sort=email')).body);

      expect([first.items.length, second.items.length, third.items.length]).toEqual([2, 2, 1]);
      expect(first.total).toBe(5);
      const ids = [...first.items, ...second.items, ...third.items].map((item) => item.userId);
      expect(new Set(ids).size).toBe(5);
    });

    it('answers an empty page past the end, with the total', async () => {
      const page = memberPageSchema.parse((await list('?limit=10&page=9')).body);

      expect(page.items).toEqual([]);
      expect(page.total).toBe(5);
    });

    it('filters by role', async () => {
      const page = memberPageSchema.parse((await list('?role=member')).body);

      expect(page.total).toBe(2);
      expect(page.items.every((item) => item.role === 'member')).toBe(true);
    });

    it('searches the name and the email without regard to case', async () => {
      const byName = memberPageSchema.parse((await list('?q=СОКОЛОВА')).body);
      const byEmail = memberPageSchema.parse((await list(`?q=BORIS.kuz`)).body);

      expect(byName.items.map((item) => item.userId)).toEqual([anna.userId]);
      expect(byEmail.items).toHaveLength(1);
    });

    it('takes % in the search as a character, not as a wildcard', async () => {
      const page = memberPageSchema.parse((await list('?q=%25')).body);

      expect(page.items.map((item) => item.displayName)).toEqual(['Виктор Лебедев 100%']);
    });

    it('takes _ in the search as a character, not as a wildcard', async () => {
      const page = memberPageSchema.parse((await list('?q=_')).body);

      expect(page.items.map((item) => item.displayName)).toEqual(['Галина_Орлова']);
    });

    it.each([
      ['a column the list does not sort by', '?sort=passwordHash'],
      ['a sort that carries SQL', `?sort=${encodeURIComponent('email;drop table users')}`],
      ['an order outside asc and desc', '?order=sideways'],
      ['a limit over the maximum', `?limit=${String(MEMBER_LIST_MAX_LIMIT + 1)}`],
      ['a zero page', '?page=0'],
      ['a search of 101 characters', `?q=${'я'.repeat(101)}`],
      ['an unknown role filter', '?role=root'],
      ['a parameter the list does not know', '?cursor=abc'],
      ['a repeated parameter', '?q=a&q=b'],
    ])('refuses %s with 400 VALIDATION_FAILED', async (_label, query) => {
      const response = await list(query);

      expect(response.status).toBe(HTTP_BAD_REQUEST);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('leaves the tables intact after the hostile queries', async () => {
      await list(`?sort=${encodeURIComponent("email'; DROP TABLE users; --")}`);
      await list(`?q=${encodeURIComponent("'; DROP TABLE users; --")}`);

      expect(await api.prisma.user.count()).toBeGreaterThan(0);
      expect(memberPageSchema.parse((await list('')).body).total).toBe(5);
    });

    it('answers a search for a quote and a backslash without error', async () => {
      const response = await list(`?q=${encodeURIComponent("o'brien\\")}`);

      expect(response.status).toBe(HTTP_OK);
      expect(memberPageSchema.parse(response.body).items).toEqual([]);
    });
  });

  describe('who may read the list', () => {
    it('lets a member with a custom role that has users:view, and nobody else of the plain roles', async () => {
      const workspace = await seedWorkspace(api);
      const viewer = await workspace.addMember('viewer');
      const member = await workspace.addMember('member');
      const roleId = await seedRole(api, workspace.organizationId, 'Кадры', [
        'users:view',
        'board:view',
      ]);
      const hr = await seedMember(api, workspace, { role: 'member', customRoleId: roleId });
      const admin = await workspace.addMember('admin');

      const statuses = await Promise.all(
        [viewer, member, hr, admin].map(
          async (who) => (await who.http.get(membersPath(workspace.organizationId))).status,
        ),
      );

      expect(statuses).toEqual([HTTP_FORBIDDEN, HTTP_FORBIDDEN, HTTP_OK, HTTP_OK]);
    });

    it('refuses a member of another organization, also for an organization that does not exist', async () => {
      const workspace = await seedWorkspace(api);
      const stranger = (await seedWorkspace(api)).owner;

      const foreign = await stranger.http.get(membersPath(workspace.organizationId));
      const absent = await stranger.http.get(membersPath(randomUUID()));

      expect(foreign.status).toBe(HTTP_FORBIDDEN);
      expect(absent.status).toBe(HTTP_FORBIDDEN);
      expect(foreign.body).toEqual(absent.body);
    });

    it('answers 401 without a token', async () => {
      const workspace = await seedWorkspace(api);

      const response = await workspace.owner.http
        .get(membersPath(workspace.organizationId))
        .unset('Authorization');

      expect(response.status).toBe(401);
    });
  });

  describe('changing a role', () => {
    it('lets an admin change a member to viewer and answers with the member', async () => {
      const workspace = await seedWorkspace(api);
      const admin = await workspace.addMember('admin');
      const member = await workspace.addMember('member');

      const response = await admin.http
        .patch(membersPath(workspace.organizationId, `/${member.userId}`))
        .send({ role: 'viewer' });

      expect(response.status).toBe(HTTP_OK);
      expect(memberSchema.parse(response.body)).toMatchObject({
        userId: member.userId,
        role: 'viewer',
        customRole: null,
      });
      expect(await roleInDb(workspace, member.userId)).toBe('viewer');
    });

    it('refuses a member without users:update, and the role stays', async () => {
      const workspace = await seedWorkspace(api);
      const member = await workspace.addMember('member');
      const viewer = await workspace.addMember('viewer');

      const response = await member.http
        .patch(membersPath(workspace.organizationId, `/${viewer.userId}`))
        .send({ role: 'member' });

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(await roleInDb(workspace, viewer.userId)).toBe('viewer');
    });

    it('does not let an admin make an owner, and the role stays', async () => {
      const workspace = await seedWorkspace(api);
      const admin = await workspace.addMember('admin');
      const member = await workspace.addMember('member');

      const response = await admin.http
        .patch(membersPath(workspace.organizationId, `/${member.userId}`))
        .send({ role: 'owner' });

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      expect(await roleInDb(workspace, member.userId)).toBe('member');
    });

    it('does not let an admin demote an owner', async () => {
      const workspace = await seedWorkspace(api);
      const admin = await workspace.addMember('admin');
      const secondOwner = await workspace.addMember('owner');

      const response = await admin.http
        .patch(membersPath(workspace.organizationId, `/${secondOwner.userId}`))
        .send({ role: 'member' });

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(await roleInDb(workspace, secondOwner.userId)).toBe('owner');
    });

    it('does not let a member with users:update hand out an admin role', async () => {
      const workspace = await seedWorkspace(api);
      const roleId = await seedRole(api, workspace.organizationId, 'Кадры', [
        'users:view',
        'users:update',
        'board:view',
      ]);
      const hr = await seedMember(api, workspace, { role: 'member', customRoleId: roleId });
      const viewer = await workspace.addMember('viewer');

      const response = await hr.http
        .patch(membersPath(workspace.organizationId, `/${viewer.userId}`))
        .send({ role: 'admin' });

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(await roleInDb(workspace, viewer.userId)).toBe('viewer');
    });

    it('gives a member a custom role and takes it away again', async () => {
      const workspace = await seedWorkspace(api);
      const member = await workspace.addMember('member');
      const roleId = await seedRole(api, workspace.organizationId, 'Аналитик', ['board:view']);
      const path = membersPath(workspace.organizationId, `/${member.userId}`);

      const given = await workspace.owner.http.patch(path).send({ customRoleId: roleId });
      const cleared = await workspace.owner.http.patch(path).send({ customRoleId: null });

      expect(memberSchema.parse(given.body).customRole).toEqual({ id: roleId, name: 'Аналитик' });
      expect(memberSchema.parse(cleared.body)).toMatchObject({ role: 'member', customRole: null });
    });

    it('refuses a custom role on an admin with 422', async () => {
      const workspace = await seedWorkspace(api);
      const member = await workspace.addMember('member');
      const roleId = await seedRole(api, workspace.organizationId, 'Аналитик', ['board:view']);

      const response = await workspace.owner.http
        .patch(membersPath(workspace.organizationId, `/${member.userId}`))
        .send({ role: 'admin', customRoleId: roleId });

      expect(response.status).toBe(HTTP_UNPROCESSABLE);
      expect(await roleInDb(workspace, member.userId)).toBe('member');
    });

    it('does not accept a custom role of another organization: it is not found', async () => {
      const workspace = await seedWorkspace(api);
      const other = await seedWorkspace(api);
      const member = await workspace.addMember('member');
      const foreignRoleId = await seedRole(api, other.organizationId, 'Чужая', ['board:view']);

      const response = await workspace.owner.http
        .patch(membersPath(workspace.organizationId, `/${member.userId}`))
        .send({ customRoleId: foreignRoleId });

      expect(response.status).toBe(HTTP_NOT_FOUND);
    });

    it('does not find a user who is not a member', async () => {
      const workspace = await seedWorkspace(api);
      const stranger = (await seedWorkspace(api)).owner;

      const response = await workspace.owner.http
        .patch(membersPath(workspace.organizationId, `/${stranger.userId}`))
        .send({ role: 'viewer' });

      expect(response.status).toBe(HTTP_NOT_FOUND);
    });

    it.each([
      ['an empty body', {}],
      ['an unknown role', { role: 'root' }],
      ['an unknown field', { role: 'member', isActive: false }],
    ])('refuses %s with 400', async (_label, body) => {
      const workspace = await seedWorkspace(api);
      const member = await workspace.addMember('member');

      const response = await workspace.owner.http
        .patch(membersPath(workspace.organizationId, `/${member.userId}`))
        .send(body);

      expect(response.status).toBe(HTTP_BAD_REQUEST);
    });
  });

  describe('the last owner', () => {
    it('cannot demote themselves', async () => {
      const workspace = await seedWorkspace(api);

      const response = await workspace.owner.http
        .patch(membersPath(workspace.organizationId, `/${workspace.owner.userId}`))
        .send({ role: 'admin' });

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(response.body)).toBe('LAST_OWNER_REQUIRED');
      expect(await roleInDb(workspace, workspace.owner.userId)).toBe('owner');
    });

    it('cannot remove themselves', async () => {
      const workspace = await seedWorkspace(api);

      const response = await workspace.owner.http.delete(
        membersPath(workspace.organizationId, `/${workspace.owner.userId}`),
      );

      expect(response.status).toBe(HTTP_CONFLICT);
      expect(errorCodeOf(response.body)).toBe('LAST_OWNER_REQUIRED');
      expect(await roleInDb(workspace, workspace.owner.userId)).toBe('owner');
    });

    it('can step down when another owner stays', async () => {
      const workspace = await seedWorkspace(api);
      await workspace.addMember('owner');

      const response = await workspace.owner.http
        .patch(membersPath(workspace.organizationId, `/${workspace.owner.userId}`))
        .send({ role: 'admin' });

      expect(response.status).toBe(HTTP_OK);
    });

    it('lets exactly one of two owners step down when both try at once', async () => {
      const workspace = await seedWorkspace(api);
      const second = await workspace.addMember('owner');
      const stepDown = (who: TestMember) =>
        who.http
          .patch(membersPath(workspace.organizationId, `/${who.userId}`))
          .send({ role: 'admin' });

      const responses = await Promise.all([stepDown(workspace.owner), stepDown(second)]);

      expect(responses.map((response) => response.status).sort()).toEqual([HTTP_OK, HTTP_CONFLICT]);
      const loser = responses.find((response) => response.status === HTTP_CONFLICT);
      expect(errorCodeOf(loser?.body)).toBe('LAST_OWNER_REQUIRED');
      expect(
        await api.prisma.membership.count({
          where: { organizationId: workspace.organizationId, role: 'owner' },
        }),
      ).toBe(1);
    });

    it('keeps an owner when two owners demote each other at once', async () => {
      const workspace = await seedWorkspace(api);
      const second = await workspace.addMember('owner');
      const demote = (actor: TestMember, target: TestMember) =>
        actor.http
          .patch(membersPath(workspace.organizationId, `/${target.userId}`))
          .send({ role: 'member' });

      const responses = await Promise.all([
        demote(workspace.owner, second),
        demote(second, workspace.owner),
      ]);

      expect(responses.filter((response) => response.status === HTTP_OK)).toHaveLength(1);
      expect(
        responses.filter((response) => response.status !== HTTP_OK).map((r) => r.status)[0],
      ).toBeOneOf([HTTP_FORBIDDEN, HTTP_CONFLICT]);
      expect(
        await api.prisma.membership.count({
          where: { organizationId: workspace.organizationId, role: 'owner' },
        }),
      ).toBe(1);
    });

    it('keeps an owner when two owners remove each other at once', async () => {
      const workspace = await seedWorkspace(api);
      const second = await workspace.addMember('owner');
      const remove = (actor: TestMember, target: TestMember) =>
        actor.http.delete(membersPath(workspace.organizationId, `/${target.userId}`));

      await Promise.all([remove(workspace.owner, second), remove(second, workspace.owner)]);

      expect(
        await api.prisma.membership.count({
          where: { organizationId: workspace.organizationId, role: 'owner' },
        }),
      ).toBe(1);
    });
  });

  describe('removing a member', () => {
    it('removes the membership and the access that came with it', async () => {
      const workspace = await seedWorkspace(api);
      const admin = await workspace.addMember('admin');
      const viewer = await workspace.addMember('viewer');
      const path = membersPath(workspace.organizationId, `/${viewer.userId}`);

      const response = await admin.http.delete(path);

      expect(response.status).toBe(HTTP_NO_CONTENT);
      expect(await roleInDb(workspace, viewer.userId)).toBeUndefined();
      const afterwards = await viewer.http.get(membersPath(workspace.organizationId));
      expect(afterwards.status).toBe(HTTP_FORBIDDEN);
    });

    it('refuses a member without users:delete', async () => {
      const workspace = await seedWorkspace(api);
      const member = await workspace.addMember('member');
      const viewer = await workspace.addMember('viewer');

      const response = await member.http.delete(
        membersPath(workspace.organizationId, `/${viewer.userId}`),
      );

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(await roleInDb(workspace, viewer.userId)).toBe('viewer');
    });

    it('does not let an admin remove an owner', async () => {
      const workspace = await seedWorkspace(api);
      const admin = await workspace.addMember('admin');

      const response = await admin.http.delete(
        membersPath(workspace.organizationId, `/${workspace.owner.userId}`),
      );

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(await roleInDb(workspace, workspace.owner.userId)).toBe('owner');
    });

    it('does not reach a member of another organization', async () => {
      const workspace = await seedWorkspace(api);
      const other = await seedWorkspace(api);

      const response = await other.owner.http.delete(
        membersPath(workspace.organizationId, `/${workspace.owner.userId}`),
      );

      expect(response.status).toBe(HTTP_FORBIDDEN);
      expect(await roleInDb(workspace, workspace.owner.userId)).toBe('owner');
    });

    it('does not remove a member of another organization by the id of its own organization', async () => {
      const workspace = await seedWorkspace(api);
      const other = await seedWorkspace(api);

      const response = await workspace.owner.http.delete(
        membersPath(workspace.organizationId, `/${other.owner.userId}`),
      );

      expect(response.status).toBe(HTTP_NOT_FOUND);
      expect(await roleInDb(other, other.owner.userId)).toBe('owner');
    });
  });
});
