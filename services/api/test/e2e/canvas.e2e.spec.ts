import { randomUUID } from 'node:crypto';
import { CommandBus } from '@nestjs/cqrs';
import {
  CANVAS_PAGE_MAX_LIMIT,
  canvasSchema,
  canvasVersionSchema,
  canvasVersionsPageSchema,
  canvasesPageSchema,
  MAX_CANVAS_VERSIONS,
  MAX_PROJECT_CANVASES,
  type CanvasOperation,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApplyCanvasOperationCommand } from '../../src/application/canvases/apply-canvas-operation.command.js';
import {
  createNodeOp,
  createCanvas,
  getCanvasView,
  nodeOf,
  withoutRateLimits,
} from './support/canvas-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const UNKNOWN_ID = '0b9d2f64-7c18-4e35-a6d1-9f4b8c2e5a70';

describe('canvases REST API (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  let foreign: TestWorkspace;
  let viewer: TestMember;
  let member: TestMember;

  function apply(canvasId: string, operation: CanvasOperation) {
    return api.app
      .get(CommandBus)
      .execute(new ApplyCanvasOperationCommand(canvasId, operation, workspace.owner.userId));
  }

  async function saveVersion(canvasId: string, label: string) {
    const response = await workspace.owner.http
      .post(`/canvases/${canvasId}/versions`)
      .send({ label });
    expect(response.status).toBe(201);
    return canvasVersionSchema.parse(response.body);
  }

  beforeAll(async () => {
    api = await createApiTestApp({ overrides: withoutRateLimits });
    workspace = await seedWorkspace(api);
    foreign = await seedWorkspace(api);
    viewer = await workspace.addMember('viewer');
    member = await workspace.addMember('member');
  });

  afterAll(async () => {
    await api.app.close();
  });

  describe('POST /projects/:projectId/canvases', () => {
    it('creates an empty canvas at revision 0 for a member', async () => {
      const response = await member.http
        .post(`/projects/${workspace.projectId}/canvases`)
        .send({ name: '  Платёжный контур  ' });

      expect(response.status).toBe(201);
      const canvas = canvasSchema.parse(response.body);
      expect(canvas).toMatchObject({
        projectId: workspace.projectId,
        name: 'Платёжный контур',
        revision: 0,
      });
      const view = await getCanvasView(member.http, canvas.id);
      expect(view.document).toEqual({ nodes: [], edges: [] });
    });

    it('refuses a viewer with 403', async () => {
      const response = await viewer.http
        .post(`/projects/${workspace.projectId}/canvases`)
        .send({ name: 'Схема' });

      expect(response.status).toBe(403);
      expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
    });

    it('refuses a project of another organization with the same 403 as a missing project', async () => {
      const foreignProject = await workspace.owner.http
        .post(`/projects/${foreign.projectId}/canvases`)
        .send({ name: 'Схема' });
      const missingProject = await workspace.owner.http
        .post(`/projects/${UNKNOWN_ID}/canvases`)
        .send({ name: 'Схема' });

      expect(foreignProject.status).toBe(403);
      expect(missingProject.status).toBe(403);
      expect(foreignProject.body).toEqual(missingProject.body);
    });

    it.each([
      ['an empty name', { name: '' }],
      ['a blank name', { name: '   ' }],
      ['a name with U+0000', { name: 'a\u0000b' }],
      ['a name over the limit', { name: 'я'.repeat(121) }],
      ['an unknown field', { name: 'Схема', revision: 5 }],
      ['no name', {}],
    ])('rejects %s with 400 VALIDATION_FAILED', async (_title, body) => {
      const response = await workspace.owner.http
        .post(`/projects/${workspace.projectId}/canvases`)
        .send(body);

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('refuses the canvas over the per-project limit with 409 LIMIT_EXCEEDED', async () => {
      const crowded = await seedWorkspace(api);
      await api.prisma.canvas.createMany({
        data: Array.from({ length: MAX_PROJECT_CANVASES }, (_unused, index) => ({
          projectId: crowded.projectId,
          name: `Схема ${String(index + 1)}`,
          document: { nodes: [], edges: [] },
        })),
      });

      const response = await crowded.owner.http
        .post(`/projects/${crowded.projectId}/canvases`)
        .send({ name: 'Лишняя схема' });

      expect(response.status).toBe(409);
      expect(errorCodeOf(response.body)).toBe('LIMIT_EXCEEDED');
      expect(await api.prisma.canvas.count({ where: { projectId: crowded.projectId } })).toBe(
        MAX_PROJECT_CANVASES,
      );
    });

    it('rejects a project id that is not a uuid with 400', async () => {
      const response = await workspace.owner.http.post('/projects/1/canvases').send({ name: 'a' });

      expect(response.status).toBe(400);
    });
  });

  describe('GET /projects/:projectId/canvases', () => {
    it('pages through the canvases of a project by cursor', async () => {
      const own = await seedWorkspace(api);
      const names = ['Первая', 'Вторая', 'Третья'];
      for (const name of names) await createCanvas(own.owner.http, own.projectId, name);

      const first = await own.owner.http.get(`/projects/${own.projectId}/canvases?limit=2`);
      const firstPage = canvasesPageSchema.parse(first.body);
      const second = await own.owner.http.get(
        `/projects/${own.projectId}/canvases?limit=2&cursor=${firstPage.nextCursor ?? ''}`,
      );
      const secondPage = canvasesPageSchema.parse(second.body);

      expect(firstPage.items).toHaveLength(2);
      expect(firstPage.nextCursor).not.toBeNull();
      expect(secondPage.items).toHaveLength(1);
      expect(secondPage.nextCursor).toBeNull();
      expect([...firstPage.items, ...secondPage.items].map((canvas) => canvas.name)).toEqual(names);
    });

    it('lets a viewer read the list', async () => {
      const response = await viewer.http.get(`/projects/${workspace.projectId}/canvases`);

      expect(response.status).toBe(200);
      expect(canvasesPageSchema.safeParse(response.body).success).toBe(true);
    });

    it('does not carry documents in the list', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      await apply(canvas.id, createNodeOp(nodeOf()));

      const response = await workspace.owner.http.get(
        `/projects/${workspace.projectId}/canvases?limit=${String(CANVAS_PAGE_MAX_LIMIT)}`,
      );

      expect(JSON.stringify(response.body)).not.toContain('"nodes"');
    });

    it('answers a cursor it did not issue with 422 and a limit out of range with 400', async () => {
      const badCursor = await workspace.owner.http.get(
        `/projects/${workspace.projectId}/canvases?cursor=bm90LWEtY3Vyc29y`,
      );
      const zeroLimit = await workspace.owner.http.get(
        `/projects/${workspace.projectId}/canvases?limit=0`,
      );
      const hugeLimit = await workspace.owner.http.get(
        `/projects/${workspace.projectId}/canvases?limit=${String(CANVAS_PAGE_MAX_LIMIT + 1)}`,
      );

      expect(badCursor.status).toBe(422);
      expect(errorCodeOf(badCursor.body)).toBe('INVALID_POSITION');
      expect(zeroLimit.status).toBe(400);
      expect(hugeLimit.status).toBe(400);
    });

    it('refuses a project of another organization with 403', async () => {
      const response = await foreign.owner.http.get(`/projects/${workspace.projectId}/canvases`);

      expect(response.status).toBe(403);
    });
  });

  describe('GET /canvases/:canvasId', () => {
    it('returns the document with the revision after operations', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const node = nodeOf();
      await apply(canvas.id, createNodeOp(node));

      const view = await getCanvasView(viewer.http, canvas.id);

      expect(view.canvas.revision).toBe(1);
      expect(view.document.nodes).toEqual([node]);
    });

    it('answers a missing canvas and a canvas of another organization with the same 403', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);

      const foreignRead = await foreign.owner.http.get(`/canvases/${canvas.id}`);
      const missingRead = await foreign.owner.http.get(`/canvases/${UNKNOWN_ID}`);

      expect(foreignRead.status).toBe(403);
      expect(missingRead.status).toBe(403);
      expect(foreignRead.body).toEqual(missingRead.body);
    });

    it('answers 400 for an id that is not a uuid', async () => {
      const response = await workspace.owner.http.get('/canvases/not-a-uuid');

      expect(response.status).toBe(400);
    });

    it('answers a corrupted stored document with a coded 500 and no content', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      await api.prisma.canvas.update({
        where: { id: canvas.id },
        data: { document: { nodes: [{ id: 'secret-marker' }], edges: [] } },
      });

      const response = await workspace.owner.http.get(`/canvases/${canvas.id}`);

      expect(response.status).toBe(500);
      expect(errorCodeOf(response.body)).toBe('INTERNAL');
      expect(JSON.stringify(response.body)).not.toContain('secret-marker');
    });
  });

  describe('versions', () => {
    it('saves a snapshot of the document at the current revision', async () => {
      const canvas = await createCanvas(member.http, workspace.projectId);
      await apply(canvas.id, createNodeOp(nodeOf()));

      const version = await saveVersion(canvas.id, '  Перед миграцией  ');

      expect(version).toMatchObject({
        canvasId: canvas.id,
        number: 1,
        label: 'Перед миграцией',
        revision: 1,
        createdBy: workspace.owner.userId,
      });
    });

    it('numbers versions one after another when saved at the same time', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const SAVES = 5;

      const versions = await Promise.all(
        Array.from({ length: SAVES }, (_unused, index) =>
          saveVersion(canvas.id, `Версия ${String(index)}`),
        ),
      );

      expect(
        versions.map((version) => version.number).sort((first, second) => first - second),
      ).toEqual([1, 2, 3, 4, 5]);
    });

    it('lists versions newest first, page by page, without documents', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      for (const label of ['Одна', 'Две', 'Три']) await saveVersion(canvas.id, label);

      const first = await viewer.http.get(`/canvases/${canvas.id}/versions?limit=2`);
      const firstPage = canvasVersionsPageSchema.parse(first.body);
      const second = await viewer.http.get(
        `/canvases/${canvas.id}/versions?limit=2&cursor=${firstPage.nextCursor ?? ''}`,
      );
      const secondPage = canvasVersionsPageSchema.parse(second.body);

      expect(firstPage.items.map((version) => version.label)).toEqual(['Три', 'Две']);
      expect(secondPage.items.map((version) => version.label)).toEqual(['Одна']);
      expect(secondPage.nextCursor).toBeNull();
      expect(JSON.stringify(first.body)).not.toContain('"nodes"');
    });

    it.each([
      ['an empty label', { label: '' }],
      ['a label with U+0000', { label: 'a\u0000b' }],
      ['a label with a line break', { label: 'a\nb' }],
      ['a label over the limit', { label: 'я'.repeat(121) }],
      ['a document in the body', { label: 'a', document: { nodes: [], edges: [] } }],
    ])('rejects %s with 400 VALIDATION_FAILED', async (_title, body) => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);

      const response = await workspace.owner.http
        .post(`/canvases/${canvas.id}/versions`)
        .send(body);

      expect(response.status).toBe(400);
      expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
    });

    it('refuses the 201st version with 409 LIMIT_EXCEEDED', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      await api.prisma.canvasVersion.createMany({
        data: Array.from({ length: MAX_CANVAS_VERSIONS }, (_unused, index) => ({
          canvasId: canvas.id,
          number: index + 1,
          label: `v${String(index + 1)}`,
          revision: 0,
          document: { nodes: [], edges: [] },
        })),
      });

      const response = await workspace.owner.http
        .post(`/canvases/${canvas.id}/versions`)
        .send({ label: 'Лишняя' });

      expect(response.status).toBe(409);
      expect(errorCodeOf(response.body)).toBe('LIMIT_EXCEEDED');
      expect(await api.prisma.canvasVersion.count({ where: { canvasId: canvas.id } })).toBe(
        MAX_CANVAS_VERSIONS,
      );
    });

    it('answers the versions of a canvas that does not exist with 403, as for a foreign one', async () => {
      const response = await foreign.owner.http.get(`/canvases/${UNKNOWN_ID}/versions`);

      expect(response.status).toBe(403);
    });
  });

  describe('POST /canvases/:canvasId/versions/:versionId/restore', () => {
    it('replaces the document with the version, bumps the revision and keeps the replaced state', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const kept = nodeOf({ label: 'Остаётся' });
      const dropped = nodeOf({ label: 'Исчезнет' });
      await apply(canvas.id, createNodeOp(kept));
      const version = await saveVersion(canvas.id, 'Чистая');
      await apply(canvas.id, createNodeOp(dropped));

      const response = await member.http.post(
        `/canvases/${canvas.id}/versions/${version.id}/restore`,
      );

      expect(response.status).toBe(200);
      const reloaded = await getCanvasView(member.http, canvas.id);
      expect(reloaded.canvas.revision).toBe(3);
      expect(reloaded.document.nodes).toEqual([kept]);
      expect(response.body).toEqual(reloaded);
      const versions = canvasVersionsPageSchema.parse(
        (await member.http.get(`/canvases/${canvas.id}/versions`)).body,
      );
      expect(versions.items[0]).toMatchObject({
        number: 2,
        label: 'До отката к версии 1',
        revision: 2,
      });
    });

    it('can undo a restore by restoring the snapshot taken before it', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const node = nodeOf();
      const empty = await saveVersion(canvas.id, 'Пустая');
      await apply(canvas.id, createNodeOp(node));
      await workspace.owner.http.post(`/canvases/${canvas.id}/versions/${empty.id}/restore`);
      const versions = canvasVersionsPageSchema.parse(
        (await workspace.owner.http.get(`/canvases/${canvas.id}/versions`)).body,
      );
      const before = versions.items[0];

      await workspace.owner.http.post(
        `/canvases/${canvas.id}/versions/${before?.id ?? ''}/restore`,
      );

      expect((await getCanvasView(workspace.owner.http, canvas.id)).document.nodes).toEqual([node]);
    });

    it('restores when the canvas keeps 200 saved versions, taking the snapshot as an automatic one', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const kept = nodeOf({ label: 'Остаётся' });
      await apply(canvas.id, createNodeOp(kept));
      const target = await saveVersion(canvas.id, 'Чистая');
      await apply(canvas.id, createNodeOp(nodeOf({ label: 'Исчезнет' })));
      await api.prisma.canvasVersion.createMany({
        data: Array.from({ length: MAX_CANVAS_VERSIONS - 1 }, (_unused, index) => ({
          canvasId: canvas.id,
          number: index + 2,
          label: `v${String(index + 2)}`,
          revision: 0,
          document: { nodes: [], edges: [] },
        })),
      });

      const response = await member.http.post(
        `/canvases/${canvas.id}/versions/${target.id}/restore`,
      );

      expect(response.status).toBe(200);
      expect((await getCanvasView(member.http, canvas.id)).document.nodes).toEqual([kept]);
      const rows = await api.prisma.canvasVersion.findMany({ where: { canvasId: canvas.id } });
      expect(rows.filter((row) => !row.automatic)).toHaveLength(MAX_CANVAS_VERSIONS);
      expect(rows.filter((row) => row.automatic).map((row) => row.label)).toEqual([
        'До отката к версии 1',
      ]);
    });

    it('keeps at most 20 automatic versions and no saved one is lost to them', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const target = await saveVersion(canvas.id, 'Чистая');

      for (let run = 0; run < 22; run += 1) {
        const response = await member.http.post(
          `/canvases/${canvas.id}/versions/${target.id}/restore`,
        );
        expect(response.status).toBe(200);
      }

      const rows = await api.prisma.canvasVersion.findMany({
        where: { canvasId: canvas.id },
        orderBy: { number: 'asc' },
      });
      expect(rows.filter((row) => !row.automatic).map((row) => row.id)).toEqual([target.id]);
      const automatic = rows.filter((row) => row.automatic).map((row) => row.number);
      expect(automatic).toEqual(Array.from({ length: 20 }, (_unused, index) => 4 + index));
    });

    it('refuses a viewer with 403 and leaves the canvas as it was', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);
      const version = await saveVersion(canvas.id, 'Снимок');

      const response = await viewer.http.post(
        `/canvases/${canvas.id}/versions/${version.id}/restore`,
      );

      expect(response.status).toBe(403);
      expect((await getCanvasView(viewer.http, canvas.id)).canvas.revision).toBe(0);
    });

    it('answers 404 for a version that does not exist', async () => {
      const canvas = await createCanvas(workspace.owner.http, workspace.projectId);

      const response = await workspace.owner.http.post(
        `/canvases/${canvas.id}/versions/${randomUUID()}/restore`,
      );

      expect(response.status).toBe(404);
      expect(errorCodeOf(response.body)).toBe('NOT_FOUND');
    });
  });
});
