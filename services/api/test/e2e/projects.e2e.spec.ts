import { randomUUID } from 'node:crypto';
import {
  PROJECT_MEMBERS_MAX,
  PROJECTS_MAX,
  boardViewSchema,
  projectListResponseSchema,
  projectMembersResponseSchema,
  projectSummarySchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { createBoard } from './support/kanban-requests.js';
import {
  issueAccessToken,
  seedWorkspace,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const NOT_FOUND = 404;

describe('Projects REST (e2e)', () => {
  let api: ApiTestApp;
  let own: TestWorkspace;
  let foreign: TestWorkspace;

  beforeAll(async () => {
    api = await createApiTestApp();
    own = await seedWorkspace(api);
    foreign = await seedWorkspace(api);
  });

  afterAll(async () => {
    await api.app.close();
  });

  describe('GET /projects', () => {
    it('lists the projects of the own organization with their boards, not those of another', async () => {
      const board = await createBoard(own.owner.http, own.projectId, 'Спринт 12');
      await createBoard(foreign.owner.http, foreign.projectId, 'Чужая доска');

      const response = await own.owner.http.get('/projects');

      expect(response.status).toBe(200);
      const { items } = projectListResponseSchema.parse(response.body);
      expect(items.map((project) => project.id)).toEqual([own.projectId]);
      expect(items[0]).toMatchObject({
        organizationId: own.organizationId,
        key: 'E2E',
        boards: [{ id: board.id, name: 'Спринт 12' }],
      });
    });

    it('answers a viewer too: the list is scoped by membership, not by a permission', async () => {
      const viewer = await own.addMember('viewer');

      const response = await viewer.http.get('/projects');

      expect(response.status).toBe(200);
      expect(projectListResponseSchema.parse(response.body).items).toHaveLength(1);
    });

    it('hides an archived board', async () => {
      const workspace = await seedWorkspace(api);
      const kept = await createBoard(workspace.owner.http, workspace.projectId, 'Живая');
      const dropped = await createBoard(workspace.owner.http, workspace.projectId, 'Архивная');
      await workspace.owner.http.delete(`/boards/${dropped.id}`).expect(204);

      const response = await workspace.owner.http.get('/projects');

      const [project] = projectListResponseSchema.parse(response.body).items;
      expect(project?.boards.map((board) => board.id)).toEqual([kept.id]);
    });

    it('lists the projects of every organization the user belongs to', async () => {
      const workspace = await seedWorkspace(api);
      const other = await seedWorkspace(api);
      await api.prisma.membership.create({
        data: {
          organizationId: other.organizationId,
          userId: workspace.owner.userId,
          role: 'member',
        },
      });

      const response = await workspace.owner.http.get('/projects');

      const ids = projectListResponseSchema.parse(response.body).items.map((project) => project.id);
      expect(ids.sort()).toEqual([workspace.projectId, other.projectId].sort());
    });

    it('returns an empty list for a user without memberships', async () => {
      const user = await api.prisma.user.create({
        data: { email: `lonely-${randomUUID()}@example.com`, displayName: 'Без организации' },
      });
      const token = await issueAccessToken(api, user.id);

      const response = await request(api.server)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ items: [] });
    });

    it('is closed to a caller without an access token', async () => {
      const response = await request(api.server).get('/projects');

      expect(response.status).toBe(401);
    });

    it('caps the list at PROJECTS_MAX projects', async () => {
      const workspace = await seedWorkspace(api);
      await api.prisma.project.createMany({
        data: Array.from({ length: PROJECTS_MAX + 5 }, (_, index) => ({
          organizationId: workspace.organizationId,
          key: `P${String(index)}`,
          name: `Проект ${String(index).padStart(3, '0')}`,
        })),
      });

      const response = await workspace.owner.http.get('/projects');

      expect(projectListResponseSchema.parse(response.body).items).toHaveLength(PROJECTS_MAX);
    });
  });

  describe('POST /projects', () => {
    const payload = { name: 'Платформа', key: 'PLAT' };

    async function registeredOwner(): Promise<TestWorkspace> {
      const workspace = await seedWorkspace(api);
      await api.prisma.project.deleteMany({ where: { organizationId: workspace.organizationId } });
      return workspace;
    }

    it('lets an owner create a project: 201 with the first board "Основная" and its four columns', async () => {
      const workspace = await registeredOwner();

      const response = await workspace.owner.http.post('/projects').send(payload);

      expect(response.status).toBe(201);
      const project = projectSummarySchema.parse(response.body);
      expect(project).toMatchObject({
        organizationId: workspace.organizationId,
        key: 'PLAT',
        name: 'Платформа',
        boards: [{ name: 'Основная' }],
      });
      const board = await workspace.owner.http.get(`/boards/${project.boards[0]?.id ?? ''}`);
      expect(board.status).toBe(200);
      const view = boardViewSchema.parse(board.body);
      expect(view.columns.map((column) => column.name)).toEqual([
        'Бэклог',
        'В работе',
        'Ревью',
        'Готово',
      ]);
      const listed = await workspace.owner.http.get('/projects');
      expect(projectListResponseSchema.parse(listed.body).items.map((item) => item.id)).toEqual([
        project.id,
      ]);
    });

    it('lets an admin create a project', async () => {
      const workspace = await registeredOwner();
      const admin = await workspace.addMember('admin');

      const response = await admin.http.post('/projects').send(payload);

      expect(response.status).toBe(201);
    });

    it.each(['member', 'viewer'] as const)('answers a %s 403 and creates nothing', async (role) => {
      const workspace = await registeredOwner();
      const caller = await workspace.addMember(role);

      const response = await caller.http
        .post('/projects')
        .send({ ...payload, organizationId: workspace.organizationId });

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
      expect(
        await api.prisma.project.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(0);
    });

    it('answers 403 for an owner of another organization naming this one', async () => {
      const workspace = await registeredOwner();
      const stranger = await seedWorkspace(api);

      const response = await stranger.owner.http
        .post('/projects')
        .send({ ...payload, organizationId: workspace.organizationId });

      expect(response.status).toBe(403);
    });

    it('answers 409 PROJECT_KEY_TAKEN for a repeated key of the organization', async () => {
      const workspace = await registeredOwner();
      await workspace.owner.http.post('/projects').send(payload).expect(201);

      const response = await workspace.owner.http
        .post('/projects')
        .send({ name: 'Другое', key: 'PLAT' });

      expect(response.status).toBe(409);
      expect(errorCodeOf(response.body)).toBe('PROJECT_KEY_TAKEN');
      expect(
        await api.prisma.project.count({ where: { organizationId: workspace.organizationId } }),
      ).toBe(1);
    });

    it('allows the same key in another organization', async () => {
      const workspace = await registeredOwner();
      const other = await registeredOwner();
      await workspace.owner.http.post('/projects').send(payload).expect(201);

      const response = await other.owner.http.post('/projects').send(payload);

      expect(response.status).toBe(201);
    });

    it.each(['p', 'PLATFORM-1', 'ОМНИ', 'A', 'ABCDEFGHIJK'])(
      'answers 400 for the key %j',
      async (key) => {
        const workspace = await registeredOwner();

        const response = await workspace.owner.http
          .post('/projects')
          .send({ name: 'Платформа', key });

        expect(response.status).toBe(400);
        expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
      },
    );

    it('answers 400 for a missing name and for a field the contract does not know', async () => {
      const workspace = await registeredOwner();

      await workspace.owner.http.post('/projects').send({ key: 'PLAT' }).expect(400);
      await workspace.owner.http
        .post('/projects')
        .send({ ...payload, role: 'owner' })
        .expect(400);
    });

    it('answers 400 when the caller belongs to several organizations and names none', async () => {
      const workspace = await registeredOwner();
      const other = await seedWorkspace(api);
      await api.prisma.membership.create({
        data: {
          organizationId: other.organizationId,
          userId: workspace.owner.userId,
          role: 'member',
        },
      });

      const response = await workspace.owner.http.post('/projects').send(payload);

      expect(response.status).toBe(400);
    });

    it('is closed to a caller without an access token', async () => {
      const response = await request(api.server).post('/projects').send(payload);

      expect(response.status).toBe(401);
    });

    it('answers 409 PLAN_LIMIT_EXCEEDED on Free once its three boards are used, and 201 after the switch to Team', async () => {
      const workspace = await seedWorkspace(api, { plan: 'free', seatCount: 5 });
      await api.prisma.project.deleteMany({ where: { organizationId: workspace.organizationId } });
      for (const key of ['ONE', 'TWO', 'THREE']) {
        await workspace.owner.http.post('/projects').send({ name: key, key }).expect(201);
      }

      const refused = await workspace.owner.http.post('/projects').send(payload);

      expect(refused.status).toBe(409);
      expect(errorCodeOf(refused.body)).toBe('PLAN_LIMIT_EXCEEDED');
      await api.prisma.organization.update({
        where: { id: workspace.organizationId },
        data: { plan: 'team' },
      });
      await workspace.owner.http.post('/projects').send(payload).expect(201);
    });
  });

  describe('GET /projects/:projectId/members', () => {
    it('lists the organization members with id, display name and role only', async () => {
      const workspace = await seedWorkspace(api);
      const member = await workspace.addMember('member');

      const response = await workspace.owner.http.get(`/projects/${workspace.projectId}/members`);

      expect(response.status).toBe(200);
      const { items } = projectMembersResponseSchema.parse(response.body);
      expect(items.map((item) => [item.id, item.role]).sort()).toEqual(
        [
          [workspace.owner.userId, 'owner'],
          [member.userId, 'member'],
        ].sort(),
      );
      for (const item of items) {
        expect(Object.keys(item).sort()).toEqual(['displayName', 'id', 'role']);
      }
    });

    it('never puts an email into the response body', async () => {
      const workspace = await seedWorkspace(api);
      await workspace.addMember('member');

      const response = await workspace.owner.http.get(`/projects/${workspace.projectId}/members`);

      expect(response.text).not.toContain('@');
      expect(response.text).not.toContain('example.com');
    });

    it('answers a viewer, who may read the board and so may see who is on the team', async () => {
      const workspace = await seedWorkspace(api);
      const viewer = await workspace.addMember('viewer');

      const response = await viewer.http.get(`/projects/${workspace.projectId}/members`);

      expect(response.status).toBe(200);
    });

    it('answers 404 NOT_FOUND for the project of another organization', async () => {
      const response = await own.owner.http.get(`/projects/${foreign.projectId}/members`);

      expect(response.status).toBe(NOT_FOUND);
      expect(errorCodeOf(response.body)).toBe('NOT_FOUND');
      expect(response.text).not.toContain(foreign.owner.userId);
    });

    it('answers the same 404 for a project that does not exist', async () => {
      const foreignResponse = await own.owner.http.get(`/projects/${foreign.projectId}/members`);
      const missingResponse = await own.owner.http.get(`/projects/${randomUUID()}/members`);

      expect(missingResponse.status).toBe(NOT_FOUND);
      expect(missingResponse.body).toEqual(foreignResponse.body);
    });

    it('answers 400 for an id that is not a uuid', async () => {
      const response = await own.owner.http.get('/projects/not-a-uuid/members');

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('is closed to a caller without an access token', async () => {
      const response = await request(api.server).get(`/projects/${own.projectId}/members`);

      expect(response.status).toBe(401);
    });

    it('caps the list at PROJECT_MEMBERS_MAX members', async () => {
      const workspace = await seedWorkspace(api);
      const suffix = randomUUID();
      const users = Array.from({ length: PROJECT_MEMBERS_MAX + 5 }, (_, index) => ({
        id: randomUUID(),
        email: `bulk-${suffix}-${String(index)}@example.com`,
        displayName: `Участник ${String(index).padStart(4, '0')}`,
      }));
      await api.prisma.user.createMany({ data: users });
      await api.prisma.membership.createMany({
        data: users.map((user) => ({
          organizationId: workspace.organizationId,
          userId: user.id,
          role: 'member' as const,
        })),
      });

      const response = await workspace.owner.http.get(`/projects/${workspace.projectId}/members`);

      expect(projectMembersResponseSchema.parse(response.body).items).toHaveLength(
        PROJECT_MEMBERS_MAX,
      );
    });
  });
});
