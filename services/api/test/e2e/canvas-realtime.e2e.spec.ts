import {
  type CanvasChangeset,
  type CanvasView,
  CURSOR_TTL_MS,
  type ServerEvents,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CanvasReplica, sortedDocument } from './support/canvas-replica.js';
import {
  createCanvas,
  createEdgeOp,
  createNodeOp,
  deleteNodeOp,
  edgeOf,
  getCanvasView,
  groupOf,
  joinCanvasIntent,
  nodeOf,
  operationIntent,
  selectionIntent,
  updateNodeOp,
  withoutRateLimits,
} from './support/canvas-fixtures.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const ALWAYS_ACCEPTED_OPERATIONS = 3;

describe('canvas realtime (e2e)', () => {
  let api: ApiTestApp;
  let secondApi: ApiTestApp;
  let workspace: TestWorkspace;
  let owner: TestMember;
  let member: TestMember;
  let viewer: TestMember;
  const clients: TestClient[] = [];

  async function connectTo(target: ApiTestApp, who: TestMember): Promise<TestClient> {
    const client = await TestClient.connected(baseUrlOf(target), who.accessToken);
    clients.push(client);
    return client;
  }

  async function joinedCanvas(
    who: TestMember,
    canvasId: string,
    target: ApiTestApp = api,
  ): Promise<TestClient> {
    const client = await connectTo(target, who);
    expect(await client.intent('room.join', joinCanvasIntent(canvasId))).toMatchObject({
      ok: true,
    });
    return client;
  }

  async function collectChangesets(client: TestClient, count: number): Promise<CanvasChangeset[]> {
    const changesets: CanvasChangeset[] = [];
    for (let received = 0; received < count; received += 1) {
      changesets.push((await client.next('canvas.changed')).changeset);
    }
    return changesets.sort((first, second) => first.revision - second.revision);
  }

  function replicaFrom(start: CanvasView, changesets: readonly CanvasChangeset[]): CanvasReplica {
    const replica = new CanvasReplica(start);
    for (const changeset of changesets) {
      if (changeset.revision > replica.revision) replica.apply(changeset);
    }
    return replica;
  }

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true, overrides: withoutRateLimits });
    secondApi = await createApiTestApp({ listen: true, overrides: withoutRateLimits });
    workspace = await seedWorkspace(api);
    owner = workspace.owner;
    member = await workspace.addMember('member');
    viewer = await workspace.addMember('viewer');
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
    await secondApi.app.close();
  });

  describe('joining', () => {
    it('lets a viewer join the room of a canvas of the project and shows who is there', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const ownerClient = await joinedCanvas(owner, canvas.id);

      const viewerClient = await connectTo(api, viewer);
      const ack = await viewerClient.intent('room.join', joinCanvasIntent(canvas.id));

      expect(ack).toMatchObject({ ok: true, data: { room: { kind: 'canvas', id: canvas.id } } });
      const joined = await ownerClient.next('presence.joined');
      expect(joined.participant.userId).toBe(viewer.userId);
    });
  });

  describe('operations', () => {
    it('acks the revision, and sends the changeset to everyone in the room, the sender included', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const sender = await joinedCanvas(member, canvas.id);
      const watcher = await joinedCanvas(viewer, canvas.id);
      const node = nodeOf();
      const operation = createNodeOp(node);

      const ack = await sender.intent('canvas.operation', operationIntent(canvas.id, operation));

      expect(ack).toEqual({ ok: true, data: { revision: 1 } });
      for (const client of [sender, watcher]) {
        const { changeset } = await client.next('canvas.changed');
        expect(changeset).toMatchObject({
          canvasId: canvas.id,
          revision: 1,
          opId: operation.opId,
          actorId: member.userId,
          upsertedNodes: [node],
          removedNodeIds: [],
        });
      }
    });

    it('takes the author of an operation from the connection, not from the payload', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const sender = await joinedCanvas(member, canvas.id);

      const ack = await sender.intent('canvas.operation', {
        ...operationIntent(canvas.id, createNodeOp(nodeOf())),
        actorId: owner.userId,
      });

      expect(ack).toMatchObject({ ok: false, error: { code: 'invalid_payload' } });
    });

    it('reports what a node deletion took with it: its edges and the parent of its children', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(member, canvas.id);
      const group = groupOf({ position: { x: 500, y: 300 } });
      const child = nodeOf({ parentId: group.id, position: { x: 10, y: 20 } });
      const other = nodeOf();
      const edge = edgeOf(group.id, other.id);
      for (const operation of [group, child, other].map(createNodeOp)) {
        await client.intent('canvas.operation', operationIntent(canvas.id, operation));
      }
      await client.intent('canvas.operation', operationIntent(canvas.id, createEdgeOp(edge)));
      await collectChangesets(client, 4);

      await client.intent('canvas.operation', operationIntent(canvas.id, deleteNodeOp(group.id)));

      const { changeset } = await client.next('canvas.changed');
      expect(changeset.removedNodeIds).toEqual([group.id]);
      expect(changeset.removedEdgeIds).toEqual([edge.id]);
      expect(changeset.upsertedNodes).toEqual([
        { ...child, parentId: null, position: { x: 510, y: 320 } },
      ]);
    });

    it('rejects an operation on a node that was deleted meanwhile and changes nothing', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(member, canvas.id);
      const node = nodeOf();
      await client.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(node)));
      await client.intent('canvas.operation', operationIntent(canvas.id, deleteNodeOp(node.id)));

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, updateNodeOp(node.id, { label: 'Поздно' })),
      );

      expect(ack).toMatchObject({ ok: false, error: { code: 'not_found' } });
      expect((await getCanvasView(owner.http, canvas.id)).canvas.revision).toBe(2);
    });

    it('answers a repeated node id with conflict and keeps one node', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(member, canvas.id);
      const node = nodeOf();
      await client.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(node)));

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(node)),
      );

      expect(ack).toMatchObject({ ok: false, error: { code: 'conflict' } });
      expect((await getCanvasView(owner.http, canvas.id)).document.nodes).toEqual([node]);
    });
  });

  describe('two clients editing at once', () => {
    it('ends with the same document in both clients and after a reload', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const first = await joinedCanvas(owner, canvas.id);
      const second = await joinedCanvas(member, canvas.id);
      const shared = nodeOf({ label: 'Общий узел' });
      await first.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(shared)));
      await collectChangesets(first, 1);
      await collectChangesets(second, 1);
      const start = await getCanvasView(owner.http, canvas.id);

      const own = [nodeOf({ label: 'Первого' }), nodeOf({ label: 'Второго' })];
      const operations = [
        [first, updateNodeOp(shared.id, { label: 'Метка первого' })],
        [second, updateNodeOp(shared.id, { label: 'Метка второго' })],
        [first, updateNodeOp(shared.id, { technology: 'Go' })],
        [second, updateNodeOp(shared.id, { description: 'Описание второго' })],
        [first, createNodeOp(own[0] ?? shared)],
        [second, createNodeOp(own[1] ?? shared)],
        [first, deleteNodeOp(shared.id)],
        [second, updateNodeOp(shared.id, { label: 'После удаления' })],
      ] as const;

      const acks = await Promise.all(
        operations.map(([client, operation]) =>
          client.intent('canvas.operation', operationIntent(canvas.id, operation)),
        ),
      );

      const accepted = acks.filter((ack) => ack.ok).length;
      const rejections = acks.flatMap((ack) => (ack.ok ? [] : [ack.error.code]));
      expect(rejections.every((code) => code === 'not_found')).toBe(true);
      expect(accepted).toBeGreaterThanOrEqual(ALWAYS_ACCEPTED_OPERATIONS);
      const firstSeen = await collectChangesets(first, accepted);
      const secondSeen = await collectChangesets(second, accepted);
      const reloaded = await getCanvasView(owner.http, canvas.id);
      expect(firstSeen).toEqual(secondSeen);
      expect(reloaded.canvas.revision).toBe(start.canvas.revision + accepted);
      expect(replicaFrom(start, firstSeen).document()).toEqual(sortedDocument(reloaded.document));
      expect(replicaFrom(start, secondSeen).document()).toEqual(sortedDocument(reloaded.document));
    });

    it('keeps the later write of one field and both writes of different fields', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const first = await joinedCanvas(owner, canvas.id);
      const second = await joinedCanvas(member, canvas.id);
      const node = nodeOf();
      await first.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(node)));
      const operations = [
        [first, updateNodeOp(node.id, { label: 'Метка первого' })],
        [second, updateNodeOp(node.id, { label: 'Метка второго' })],
        [first, updateNodeOp(node.id, { technology: 'Rust' })],
        [second, updateNodeOp(node.id, { description: 'Описание' })],
      ] as const;

      await Promise.all(
        operations.map(([client, operation]) =>
          client.intent('canvas.operation', operationIntent(canvas.id, operation)),
        ),
      );

      const seen = (await collectChangesets(first, 5)).slice(1);
      const lastLabelWrite = seen
        .filter((changeset) => changeset.opId !== operations[2][1].opId)
        .filter((changeset) => changeset.opId !== operations[3][1].opId)
        .at(-1);
      const [stored] = (await getCanvasView(owner.http, canvas.id)).document.nodes;
      const expectedLabel = lastLabelWrite?.upsertedNodes[0]?.label;
      expect(stored).toMatchObject({
        label: expectedLabel,
        technology: 'Rust',
        description: 'Описание',
      });
    });
  });

  describe('across instances', () => {
    it('reaches a client connected to another API instance', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const sender = await joinedCanvas(member, canvas.id, api);
      const remote = await joinedCanvas(viewer, canvas.id, secondApi);
      const operation = createNodeOp(nodeOf());

      await sender.intent('canvas.operation', operationIntent(canvas.id, operation));

      const { changeset } = await remote.next('canvas.changed');
      expect(changeset.opId).toBe(operation.opId);
    });
  });

  describe('restore', () => {
    it('sends canvas.reset with the restored document to everyone in the room', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(member, canvas.id);
      const kept = nodeOf({ label: 'Остаётся' });
      await client.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(kept)));
      const version = (
        await owner.http.post(`/canvases/${canvas.id}/versions`).send({ label: 'Снимок' })
      ).body as { id: string };
      await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf({ label: 'Лишний' }))),
      );
      await collectChangesets(client, 2);

      const response = await owner.http.post(
        `/canvases/${canvas.id}/versions/${version.id}/restore`,
      );

      expect(response.status).toBe(200);
      const reset: ServerEvents['canvas.reset'] = await client.next('canvas.reset');
      expect(reset).toMatchObject({ canvasId: canvas.id, revision: 3 });
      expect(reset.document).toEqual({ nodes: [kept], edges: [] });
      expect(sortedDocument(reset.document)).toEqual(
        sortedDocument((await getCanvasView(owner.http, canvas.id)).document),
      );
    });
  });

  describe('selection and cursors', () => {
    it('shows a selection to the others only, then clears it when the owner leaves', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const selecting = await joinedCanvas(member, canvas.id);
      const watching = await joinedCanvas(owner, canvas.id);
      const nodeIds = [nodeOf().id, nodeOf().id];

      expect(
        await selecting.intent('selection.change', selectionIntent(canvas.id, nodeIds)),
      ).toEqual({ ok: true });

      const shown = await watching.next('selection.changed');
      expect(shown).toMatchObject({
        room: { kind: 'canvas', id: canvas.id },
        connectionId: selecting.connectionId,
        nodeIds,
      });
      await selecting.intent('room.join', joinCanvasIntent(canvas.id));
      expect(selecting.pending('selection.changed')).toBe(0);

      await selecting.intent('room.leave', joinCanvasIntent(canvas.id));

      expect(await watching.next('selection.changed')).toMatchObject({
        connectionId: selecting.connectionId,
        nodeIds: [],
      });
    });

    it('clears the selection of a connection that drops', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const selecting = await joinedCanvas(member, canvas.id);
      const watching = await joinedCanvas(owner, canvas.id);
      await selecting.intent('selection.change', selectionIntent(canvas.id, [nodeOf().id]));
      await watching.next('selection.changed');
      const connectionId = selecting.connectionId;

      selecting.close();

      expect(await watching.next('selection.changed')).toMatchObject({ connectionId, nodeIds: [] });
    });

    it('sends the cursor of a member of a canvas room to the others with its time to live', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const moving = await joinedCanvas(member, canvas.id);
      const watching = await joinedCanvas(viewer, canvas.id);

      const ack = await moving.intent('cursor.move', {
        ...joinCanvasIntent(canvas.id),
        x: 12,
        y: 34,
      });

      expect(ack).toEqual({ ok: true });
      expect(await watching.next('cursor.moved')).toMatchObject({
        room: { kind: 'canvas', id: canvas.id },
        connectionId: moving.connectionId,
        x: 12,
        y: 34,
        cursorTtlMs: CURSOR_TTL_MS,
      });
    });
  });
});
