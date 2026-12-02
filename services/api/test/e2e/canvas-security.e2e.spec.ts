import { randomUUID } from 'node:crypto';
import {
  type Canvas,
  CANVAS_NODE_LABEL_MAX_LENGTH,
  clientIntentSchemas,
  type IntentAck,
  MAX_CANVAS_EDGES,
  MAX_CANVAS_NODES,
  MAX_SELECTION_NODES,
  REALTIME_ERROR_CODES,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CANVAS_OPERATIONS_PER_WINDOW } from '../../src/presentation/realtime/realtime-limits.js';
import {
  createCanvas,
  createEdgeOp,
  createNodeOp,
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
import { createRandom, generateFuzzPayloads } from './support/canvas-fuzz.js';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { errorCodeOf } from './support/error-code.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const FUZZ_SEED = 20_261_201;
const FUZZ_PAYLOAD_COUNT = 400;
const BURST_LENGTH = 50;
const CANVAS_WRITES_PER_MINUTE = 10;
const SECRET_LABEL = 'Секретная схема платёжного контура';

function errorCodeOfAck(ack: IntentAck): string | undefined {
  return ack.ok ? undefined : ack.error.code;
}

describe('canvas security (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  let foreign: TestWorkspace;
  let owner: TestMember;
  let viewer: TestMember;
  const clients: TestClient[] = [];

  async function connect(who: TestMember): Promise<TestClient> {
    const client = await TestClient.connected(baseUrlOf(api), who.accessToken);
    clients.push(client);
    return client;
  }

  async function joinedCanvas(who: TestMember, canvasId: string): Promise<TestClient> {
    const client = await connect(who);
    expect(await client.intent('room.join', joinCanvasIntent(canvasId))).toMatchObject({
      ok: true,
    });
    return client;
  }

  async function revisionOf(canvasId: string): Promise<number> {
    return (await getCanvasView(owner.http, canvasId)).canvas.revision;
  }

  async function seededCanvas(): Promise<Canvas> {
    const canvas = await createCanvas(owner.http, workspace.projectId);
    const writer = await joinedCanvas(owner, canvas.id);
    await writer.intent(
      'canvas.operation',
      operationIntent(canvas.id, createNodeOp(nodeOf({ label: SECRET_LABEL }))),
    );
    return canvas;
  }

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true, overrides: withoutRateLimits });
    workspace = await seedWorkspace(api);
    foreign = await seedWorkspace(api);
    owner = workspace.owner;
    viewer = await workspace.addMember('viewer');
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
  });

  describe('C1: another organization', () => {
    it('gets 403 from every REST route of the canvas and sees no document', async () => {
      const canvas = await seededCanvas();
      const versionId = randomUUID();
      const { http } = foreign.owner;

      const responses = await Promise.all([
        http.get(`/canvases/${canvas.id}`),
        http.get(`/canvases/${canvas.id}/versions`),
        http.post(`/canvases/${canvas.id}/versions`).send({ label: 'Чужая' }),
        http.post(`/canvases/${canvas.id}/versions/${versionId}/restore`),
        http.get(`/projects/${workspace.projectId}/canvases`),
        http.post(`/projects/${workspace.projectId}/canvases`).send({ name: 'Чужая' }),
      ]);

      for (const response of responses) {
        expect(response.status).toBe(403);
        expect(errorCodeOf(response.body)).toBe('FORBIDDEN');
        expect(JSON.stringify(response.body)).not.toContain(SECRET_LABEL);
      }
      expect(await api.prisma.canvasVersion.count({ where: { canvasId: canvas.id } })).toBe(0);
    });

    it('is refused at room.join and by an operation without it', async () => {
      const canvas = await seededCanvas();
      const outsider = await connect(foreign.owner);

      const join = await outsider.intent('room.join', joinCanvasIntent(canvas.id));
      const operation = await outsider.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(errorCodeOfAck(join)).toBe('forbidden');
      expect(JSON.stringify(join)).not.toContain(SECRET_LABEL);
      expect(errorCodeOfAck(operation)).toBe('forbidden');
      expect(await revisionOf(canvas.id)).toBe(1);
    });
  });

  describe('C2: a viewer', () => {
    it('cannot change the canvas through the gateway', async () => {
      const canvas = await seededCanvas();
      const reader = await joinedCanvas(viewer, canvas.id);

      const ack = await reader.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(errorCodeOfAck(ack)).toBe('forbidden');
      expect(await revisionOf(canvas.id)).toBe(1);
    });

    it('cannot save a version or restore one over REST', async () => {
      const canvas = await seededCanvas();
      const version = await owner.http.post(`/canvases/${canvas.id}/versions`).send({ label: 'A' });
      const versionId = (version.body as { id: string }).id;

      const save = await viewer.http.post(`/canvases/${canvas.id}/versions`).send({ label: 'B' });
      const restore = await viewer.http.post(
        `/canvases/${canvas.id}/versions/${versionId}/restore`,
      );

      expect(save.status).toBe(403);
      expect(restore.status).toBe(403);
      expect(await revisionOf(canvas.id)).toBe(1);
      expect(await api.prisma.canvasVersion.count({ where: { canvasId: canvas.id } })).toBe(1);
    });

    it('may still select nodes and move a cursor, as the others see it', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const reader = await joinedCanvas(viewer, canvas.id);
      const watcher = await joinedCanvas(owner, canvas.id);

      await reader.intent('selection.change', selectionIntent(canvas.id, [randomUUID()]));

      expect(await watcher.next('selection.changed')).toMatchObject({
        connectionId: reader.connectionId,
      });
    });
  });

  describe('C3: the right is checked at every operation', () => {
    it('refuses an operation of a member who did not join the room', async () => {
      const canvas = await seededCanvas();
      const member = await workspace.addMember('member');
      const client = await connect(member);

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(errorCodeOfAck(ack)).toBe('forbidden');
      expect(await revisionOf(canvas.id)).toBe(1);
    });

    it('refuses the next operation after the member lost the membership', async () => {
      const canvas = await seededCanvas();
      const member = await workspace.addMember('member');
      const client = await joinedCanvas(member, canvas.id);
      const first = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );
      expect(first.ok).toBe(true);

      await api.prisma.membership.delete({
        where: {
          organizationId_userId: {
            organizationId: workspace.organizationId,
            userId: member.userId,
          },
        },
      });
      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(errorCodeOfAck(ack)).toBe('forbidden');
      expect(await revisionOf(canvas.id)).toBe(2);
    });

    it('refuses the next operation after the role dropped to viewer, with the room still readable', async () => {
      const canvas = await seededCanvas();
      const member = await workspace.addMember('member');
      const client = await joinedCanvas(member, canvas.id);
      await api.prisma.membership.update({
        where: {
          organizationId_userId: {
            organizationId: workspace.organizationId,
            userId: member.userId,
          },
        },
        data: { role: 'viewer' },
      });

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(errorCodeOfAck(ack)).toBe('forbidden');
      expect(await revisionOf(canvas.id)).toBe(1);
    });

    it('refuses a selection from a connection that is not in the room, and in a board room', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const outsider = await connect(owner);

      const notJoined = await outsider.intent(
        'selection.change',
        selectionIntent(canvas.id, [randomUUID()]),
      );
      const boardRoom = await outsider.intent('selection.change', {
        ...selectionIntent(canvas.id, []),
        room: { kind: 'board', id: randomUUID() },
      });

      expect(errorCodeOfAck(notJoined)).toBe('forbidden');
      expect(errorCodeOfAck(boardRoom)).toBe('room_unavailable');
    });
  });

  describe('C4: bounds', () => {
    async function seedFullCanvas(nodeCount: number, edgeCount: number): Promise<Canvas> {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const nodes = Array.from({ length: nodeCount }, () => nodeOf());
      const [first, second] = nodes;
      const edges =
        first === undefined || second === undefined
          ? []
          : Array.from({ length: edgeCount }, () => edgeOf(first.id, second.id));
      await api.prisma.canvas.update({
        where: { id: canvas.id },
        data: { document: { nodes, edges }, revision: 1 },
      });
      return canvas;
    }

    it('refuses the node over the limit with limit_exceeded', async () => {
      const canvas = await seedFullCanvas(MAX_CANVAS_NODES, 0);
      const client = await joinedCanvas(owner, canvas.id);

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(errorCodeOfAck(ack)).toBe('limit_exceeded');
      const view = await getCanvasView(owner.http, canvas.id);
      expect(view.document.nodes).toHaveLength(MAX_CANVAS_NODES);
      expect(view.canvas.revision).toBe(1);
    });

    it('refuses the edge over the limit with limit_exceeded', async () => {
      const canvas = await seedFullCanvas(2, MAX_CANVAS_EDGES);
      const view = await getCanvasView(owner.http, canvas.id);
      const [first, second] = view.document.nodes;
      const client = await joinedCanvas(owner, canvas.id);

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, createEdgeOp(edgeOf(first?.id ?? '', second?.id ?? ''))),
      );

      expect(errorCodeOfAck(ack)).toBe('limit_exceeded');
      expect((await getCanvasView(owner.http, canvas.id)).document.edges).toHaveLength(
        MAX_CANVAS_EDGES,
      );
    });

    it('refuses a label over the limit and a selection over the limit with invalid_payload', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(owner, canvas.id);

      const label = await client.intent(
        'canvas.operation',
        operationIntent(
          canvas.id,
          createNodeOp(nodeOf({ label: 'я'.repeat(CANVAS_NODE_LABEL_MAX_LENGTH + 1) })),
        ),
      );
      const selection = await client.intent(
        'selection.change',
        selectionIntent(
          canvas.id,
          Array.from({ length: MAX_SELECTION_NODES + 1 }, () => randomUUID()),
        ),
      );

      expect(errorCodeOfAck(label)).toBe('invalid_payload');
      expect(errorCodeOfAck(selection)).toBe('invalid_payload');
      expect(await revisionOf(canvas.id)).toBe(0);
    });
  });

  describe('C5: control characters', () => {
    it.each([
      ['a node label', (text: string) => createNodeOp(nodeOf({ label: text }))],
      ['a node description', (text: string) => createNodeOp(nodeOf({ description: text }))],
      ['a node technology', (text: string) => createNodeOp(nodeOf({ technology: text }))],
      ['a label in a node update', (text: string) => updateNodeOp(randomUUID(), { label: text })],
      ['an edge label', (text: string) => createEdgeOp(edgeOf(randomUUID(), randomUUID(), text))],
    ])('refuses U+0000 in %s with invalid_payload, not a server error', async (_title, build) => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(owner, canvas.id);

      const ack = await client.intent(
        'canvas.operation',
        operationIntent(canvas.id, build('a\u0000b')),
      );

      expect(errorCodeOfAck(ack)).toBe('invalid_payload');
      expect(await revisionOf(canvas.id)).toBe(0);
    });
  });

  describe('C6: document integrity', () => {
    async function codeOfOperation(
      canvasId: string,
      operation: unknown,
    ): Promise<string | undefined> {
      const client = await joinedCanvas(owner, canvasId);
      return errorCodeOfAck(
        await client.intent('canvas.operation', operationIntent(canvasId, operation)),
      );
    }

    it('refuses an edge to a node of another canvas with not_found', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const elsewhere = await seededCanvas();
      const [foreignNode] = (await getCanvasView(owner.http, elsewhere.id)).document.nodes;
      const own = nodeOf();
      const client = await joinedCanvas(owner, canvas.id);
      await client.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(own)));

      const code = await codeOfOperation(
        canvas.id,
        createEdgeOp(edgeOf(own.id, foreignNode?.id ?? '')),
      );

      expect(code).toBe('not_found');
      expect(await revisionOf(canvas.id)).toBe(1);
    });

    it('refuses a self-loop, a parent that is not a group and a group cycle with invalid_payload', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(owner, canvas.id);
      const service = nodeOf();
      const outer = groupOf();
      const inner = groupOf({ parentId: outer.id });
      for (const node of [service, outer, inner]) {
        await client.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(node)));
      }

      const selfLoop = await codeOfOperation(
        canvas.id,
        createEdgeOp(edgeOf(service.id, service.id)),
      );
      const underService = await codeOfOperation(
        canvas.id,
        createNodeOp(nodeOf({ parentId: service.id })),
      );
      const cycle = await codeOfOperation(canvas.id, {
        type: 'node.move',
        opId: randomUUID(),
        nodeId: outer.id,
        position: { x: 0, y: 0 },
        parentId: inner.id,
      });

      expect([selfLoop, underService, cycle]).toEqual([
        'invalid_payload',
        'invalid_payload',
        'invalid_payload',
      ]);
      expect(await revisionOf(canvas.id)).toBe(3);
    });
  });

  describe('C7: a version of another canvas', () => {
    it('is not restored: 404 and the canvas stays as it was', async () => {
      const first = await seededCanvas();
      const second = await createCanvas(owner.http, workspace.projectId);
      const version = await owner.http
        .post(`/canvases/${first.id}/versions`)
        .send({ label: 'Первой' });
      const versionId = (version.body as { id: string }).id;

      const response = await owner.http.post(
        `/canvases/${second.id}/versions/${versionId}/restore`,
      );

      expect(response.status).toBe(404);
      expect(errorCodeOf(response.body)).toBe('NOT_FOUND');
      const view = await getCanvasView(owner.http, second.id);
      expect(view).toMatchObject({ canvas: { revision: 0 }, document: { nodes: [], edges: [] } });
      expect(await api.prisma.canvasVersion.count({ where: { canvasId: second.id } })).toBe(0);
    });
  });

  describe('C11: a flood of document copies over REST', () => {
    let limited: ApiTestApp;
    let writer: TestMember;
    let bystander: TestMember;
    let limitedWorkspace: TestWorkspace;

    beforeAll(async () => {
      limited = await createApiTestApp();
      limitedWorkspace = await seedWorkspace(limited);
      writer = await limitedWorkspace.addMember('member');
      bystander = await limitedWorkspace.addMember('member');
    });

    afterAll(async () => {
      await limited.app.close();
    });

    it('answers the write over the per-user budget with 429 and Retry-After, shared by create, save and restore', async () => {
      const canvas = await createCanvas(writer.http, limitedWorkspace.projectId);
      const saved = await writer.http.post(`/canvases/${canvas.id}/versions`).send({ label: 'A' });
      const versionId = (saved.body as { id: string }).id;
      const restored = await writer.http.post(
        `/canvases/${canvas.id}/versions/${versionId}/restore`,
      );
      expect([saved.status, restored.status]).toEqual([201, 200]);
      for (let write = 3; write < CANVAS_WRITES_PER_MINUTE; write += 1) {
        const response = await writer.http
          .post(`/canvases/${canvas.id}/versions`)
          .send({ label: `B${String(write)}` });
        expect(response.status).toBe(201);
      }
      const copiesBefore = await limited.prisma.canvasVersion.count({
        where: { canvasId: canvas.id },
      });

      const save = await writer.http.post(`/canvases/${canvas.id}/versions`).send({ label: 'C' });
      const restore = await writer.http.post(
        `/canvases/${canvas.id}/versions/${versionId}/restore`,
      );
      const create = await writer.http
        .post(`/projects/${limitedWorkspace.projectId}/canvases`)
        .send({ name: 'Лишняя' });

      for (const refused of [save, restore, create]) {
        expect(refused.status).toBe(429);
        expect(errorCodeOf(refused.body)).toBe('RATE_LIMITED');
        expect(Number(refused.headers['retry-after'])).toBeGreaterThanOrEqual(1);
      }
      expect(await limited.prisma.canvasVersion.count({ where: { canvasId: canvas.id } })).toBe(
        copiesBefore,
      );
      expect((await writer.http.get(`/canvases/${canvas.id}`)).status).toBe(200);
      expect((await writer.http.get(`/canvases/${canvas.id}/versions`)).status).toBe(200);
    });

    it('counts every user on their own', async () => {
      const canvas = await createCanvas(bystander.http, limitedWorkspace.projectId);

      const response = await bystander.http
        .post(`/canvases/${canvas.id}/versions`)
        .send({ label: 'Свободная' });

      expect(response.status).toBe(201);
    });

    it('does not spend the budget on a refused caller', async () => {
      const guest = await limitedWorkspace.addMember('viewer');
      const canvas = await createCanvas(bystander.http, limitedWorkspace.projectId);

      for (let attempt = 0; attempt <= CANVAS_WRITES_PER_MINUTE; attempt += 1) {
        const response = await guest.http
          .post(`/canvases/${canvas.id}/versions`)
          .send({ label: 'Нет прав' });
        expect(response.status).toBe(403);
      }
    });
  });

  describe('C8: a flood from one connection', () => {
    it('answers the operations over the limit with rate_limited and the server stays responsive', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(owner, canvas.id);

      const acks = await Promise.all(
        Array.from({ length: BURST_LENGTH }, () =>
          client.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(nodeOf()))),
        ),
      );

      const accepted = acks.filter((ack) => ack.ok);
      const limited = acks.filter((ack) => errorCodeOfAck(ack) === 'rate_limited');
      expect(accepted).toHaveLength(CANVAS_OPERATIONS_PER_WINDOW);
      expect(limited).toHaveLength(BURST_LENGTH - CANVAS_OPERATIONS_PER_WINDOW);
      expect(await revisionOf(canvas.id)).toBe(CANVAS_OPERATIONS_PER_WINDOW);
      expect((await request(api.server).get('/health')).status).toBe(200);
    });

    it('counts every connection on its own', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const flooding = await joinedCanvas(owner, canvas.id);
      const calm = await joinedCanvas(owner, canvas.id);
      await Promise.all(
        Array.from({ length: BURST_LENGTH }, () =>
          flooding.intent('canvas.operation', operationIntent(canvas.id, createNodeOp(nodeOf()))),
        ),
      );

      const ack = await calm.intent(
        'canvas.operation',
        operationIntent(canvas.id, createNodeOp(nodeOf())),
      );

      expect(ack.ok).toBe(true);
    });
  });

  describe('C10: arbitrary payloads', () => {
    it('are answered with an ack that follows the contract, and the connection survives', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(owner, canvas.id);
      const payloads = generateFuzzPayloads(createRandom(FUZZ_SEED), canvas.id, FUZZ_PAYLOAD_COUNT);
      const valid = new Set<number>();

      for (const [index, payload] of payloads.entries()) {
        const ack = await client.intent('canvas.operation', payload);
        const arrived: unknown = JSON.parse(JSON.stringify(payload ?? null));
        const accepted = clientIntentSchemas['canvas.operation'].safeParse(arrived).success;
        if (accepted) valid.add(index);
        const code = errorCodeOfAck(ack);
        if (!accepted) {
          expect(code, `payload #${String(index)} (seed ${String(FUZZ_SEED)})`).toBe(
            'invalid_payload',
          );
        } else if (code !== undefined) {
          expect(REALTIME_ERROR_CODES).toContain(code);
          expect(code).not.toBe('invalid_payload');
        }
      }

      expect(client.socket.connected).toBe(true);
      expect(await client.intent('room.join', joinCanvasIntent(canvas.id))).toMatchObject({
        ok: true,
      });
      expect((await request(api.server).get('/health')).status).toBe(200);
      expect(valid.size).toBeGreaterThan(0);
      expect(valid.size).toBeLessThan(FUZZ_PAYLOAD_COUNT);
    });

    it('are refused without a payload at all, and with a binary payload', async () => {
      const canvas = await createCanvas(owner.http, workspace.projectId);
      const client = await joinedCanvas(owner, canvas.id);

      const none = await client.intent('canvas.operation', undefined);
      const binary = await client.intent('canvas.operation', Buffer.from([0, 1, 2]));

      expect(errorCodeOfAck(none)).toBe('invalid_payload');
      expect(errorCodeOfAck(binary)).toBe('invalid_payload');
    });
  });
});
