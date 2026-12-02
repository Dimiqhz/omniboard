import { describe, expect, it } from 'vitest';
import { InvalidCanvasOperationError } from '../errors/invalid-canvas-operation.error.js';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import { LimitExceededError } from '../errors/limit-exceeded.error.js';
import { NotFoundError } from '../errors/not-found.error.js';
import { VersionConflictError } from '../errors/version-conflict.error.js';
import { Canvas } from './canvas.js';
import { CanvasChangedEvent } from './canvas-changed.event.js';
import type { CanvasEdge } from './canvas-edge.js';
import {
  CANVAS_COORDINATE_LIMIT,
  CANVAS_EDGE_LABEL_MAX_LENGTH,
  CANVAS_NODE_LABEL_MAX_LENGTH,
  CANVAS_NODE_SIZE_MIN,
  MAX_CANVAS_EDGES,
  MAX_CANVAS_NODES,
} from './canvas-limits.js';
import type { CanvasNode } from './canvas-node.js';
import type { CanvasOperation } from './canvas-operation.js';
import { CanvasResetEvent } from './canvas-reset.event.js';

const CANVAS_ID = 'c0c0c0c0-c0c0-4c0c-8c0c-c0c0c0c0c0c0';
const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const NOW = new Date('2026-11-26T09:00:00.000Z');
const LATER = new Date('2026-11-26T09:05:00.000Z');

let counter = 0;
function uuid(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

function node(overrides: Partial<CanvasNode> = {}): CanvasNode {
  return {
    id: uuid(),
    kind: 'service',
    position: { x: 10, y: 20 },
    size: null,
    label: 'Платёжный шлюз',
    description: '',
    technology: '',
    parentId: null,
    ...overrides,
  };
}

function group(overrides: Partial<CanvasNode> = {}): CanvasNode {
  return node({
    kind: 'group',
    size: { width: 400, height: 300 },
    label: 'Контур платежей',
    ...overrides,
  });
}

function edge(source: string, target: string, overrides: Partial<CanvasEdge> = {}): CanvasEdge {
  return { id: uuid(), source, target, label: '', ...overrides };
}

function canvasWith(nodes: readonly CanvasNode[] = [], edges: readonly CanvasEdge[] = []): Canvas {
  return new Canvas({
    id: CANVAS_ID,
    projectId: PROJECT_ID,
    name: 'Схема платежей',
    revision: 4,
    nodes,
    edges,
    createdAt: NOW,
    updatedAt: NOW,
  });
}

function createNode(target: CanvasNode): CanvasOperation {
  return { type: 'node.create', opId: uuid(), node: target };
}

function updateNode(
  nodeId: string,
  patch: Extract<CanvasOperation, { type: 'node.update' }>['patch'],
) {
  return { type: 'node.update', opId: uuid(), nodeId, patch } satisfies CanvasOperation;
}

function moveNode(nodeId: string, x: number, y: number, parentId?: string | null) {
  return {
    type: 'node.move',
    opId: uuid(),
    nodeId,
    position: { x, y },
    ...(parentId === undefined ? {} : { parentId }),
  } satisfies CanvasOperation;
}

function apply(canvas: Canvas, operation: CanvasOperation) {
  return canvas.apply(operation, ACTOR, LATER);
}

describe('Canvas', () => {
  describe('create', () => {
    it('starts empty at revision 0 with a trimmed name', () => {
      const canvas = Canvas.create({
        id: CANVAS_ID,
        projectId: PROJECT_ID,
        name: '  Схема  ',
        now: NOW,
      });

      expect(canvas).toMatchObject({ name: 'Схема', revision: 0, createdAt: NOW, updatedAt: NOW });
      expect(canvas.document()).toEqual({ nodes: [], edges: [] });
    });

    it.each(['', '   ', 'я'.repeat(121)])('rejects the name %j', (name) => {
      expect(() => Canvas.create({ id: CANVAS_ID, projectId: PROJECT_ID, name, now: NOW })).toThrow(
        InvalidNameError,
      );
    });
  });

  describe('order and revision', () => {
    it('raises the revision by exactly one per operation and numbers the changeset with it', () => {
      const first = apply(canvasWith(), createNode(node()));
      const second = apply(first.canvas, createNode(node()));

      expect(first.canvas.revision).toBe(5);
      expect(first.changeset.revision).toBe(5);
      expect(second.canvas.revision).toBe(6);
      expect(second.changeset.revision).toBe(6);
    });

    it('does not change the canvas it was applied to', () => {
      const original = canvasWith([node()]);
      const before = original.document();

      apply(original, createNode(node()));

      expect(original.revision).toBe(4);
      expect(original.document()).toEqual(before);
    });

    it('records the actor, the operation id and the time', () => {
      const operation = createNode(node());

      const { canvas, changeset, events } = apply(canvasWith(), operation);

      expect(changeset).toMatchObject({
        canvasId: CANVAS_ID,
        opId: operation.opId,
        actorId: ACTOR,
      });
      expect(canvas.updatedAt).toBe(LATER);
      expect(canvas.createdAt).toBe(NOW);
      expect(events).toEqual([new CanvasChangedEvent(changeset)]);
    });

    it('leaves the document and the revision alone when the operation is rejected', () => {
      const existing = node();
      const canvas = canvasWith([existing]);

      expect(() => apply(canvas, moveNode(uuid(), 1, 1))).toThrow(NotFoundError);

      expect(canvas.revision).toBe(4);
      expect(canvas.document()).toEqual({ nodes: [existing], edges: [] });
    });
  });

  describe('node.create', () => {
    it('adds the node and reports it as upserted', () => {
      const created = node();

      const { canvas, changeset } = apply(canvasWith(), createNode(created));

      expect(canvas.nodes).toEqual([created]);
      expect(changeset).toMatchObject({
        upsertedNodes: [created],
        upsertedEdges: [],
        removedNodeIds: [],
        removedEdgeIds: [],
      });
    });

    it('rejects a second node with the same id as a conflict', () => {
      const existing = node();

      expect(() =>
        apply(canvasWith([existing]), createNode({ ...existing, label: 'Другой' })),
      ).toThrow(VersionConflictError);
    });

    it('accepts a node inside a group of the same canvas', () => {
      const parent = group();

      const { canvas } = apply(canvasWith([parent]), createNode(node({ parentId: parent.id })));

      expect(canvas.nodes.at(-1)?.parentId).toBe(parent.id);
    });

    it('rejects a parent that does not exist', () => {
      expect(() => apply(canvasWith(), createNode(node({ parentId: uuid() })))).toThrow(
        NotFoundError,
      );
    });

    it('rejects a parent that is not a group', () => {
      const service = node();

      expect(() =>
        apply(canvasWith([service]), createNode(node({ parentId: service.id }))),
      ).toThrow(InvalidCanvasOperationError);
    });

    it('rejects a node that is its own parent', () => {
      const id = uuid();

      expect(() => apply(canvasWith(), createNode(node({ id, parentId: id })))).toThrow(
        InvalidCanvasOperationError,
      );
    });

    it('rejects a group without a size and a non-group with one', () => {
      expect(() => apply(canvasWith(), createNode(group({ size: null })))).toThrow(
        InvalidCanvasOperationError,
      );
      expect(() =>
        apply(canvasWith(), createNode(node({ size: { width: 100, height: 100 } }))),
      ).toThrow(InvalidCanvasOperationError);
    });

    it.each([
      ['an empty label', { label: '   ' }],
      ['a label over the limit', { label: 'a'.repeat(CANVAS_NODE_LABEL_MAX_LENGTH + 1) }],
      ['a description over the limit', { description: 'a'.repeat(2001) }],
      ['a technology over the limit', { technology: 'a'.repeat(61) }],
      ['a coordinate out of range', { position: { x: CANVAS_COORDINATE_LIMIT + 1, y: 0 } }],
      ['a non-finite coordinate', { position: { x: Number.NaN, y: 0 } }],
    ])('rejects %s', (_name, overrides) => {
      expect(() => apply(canvasWith(), createNode(node(overrides)))).toThrow(
        InvalidCanvasOperationError,
      );
    });

    it('rejects a group side below the minimum', () => {
      const tiny = group({ size: { width: CANVAS_NODE_SIZE_MIN - 1, height: 100 } });

      expect(() => apply(canvasWith(), createNode(tiny))).toThrow(InvalidCanvasOperationError);
    });

    it('accepts the node that fills the canvas to its limit and rejects the next one', () => {
      const nodes = Array.from({ length: MAX_CANVAS_NODES - 1 }, () => node());
      const full = apply(canvasWith(nodes), createNode(node())).canvas;

      expect(full.nodes).toHaveLength(MAX_CANVAS_NODES);
      expect(() => apply(full, createNode(node()))).toThrow(LimitExceededError);
    });
  });

  describe('node.move', () => {
    it('changes the position and keeps the parent when none is named', () => {
      const parent = group();
      const child = node({ parentId: parent.id });

      const { canvas, changeset } = apply(canvasWith([parent, child]), moveNode(child.id, 50, 60));

      expect(canvas.nodes.find((n) => n.id === child.id)).toMatchObject({
        position: { x: 50, y: 60 },
        parentId: parent.id,
      });
      expect(changeset.upsertedNodes).toHaveLength(1);
    });

    it('moves a node into a group and out of it again', () => {
      const parent = group();
      const free = node();

      const inside = apply(canvasWith([parent, free]), moveNode(free.id, 1, 2, parent.id)).canvas;
      const outside = apply(inside, moveNode(free.id, 3, 4, null)).canvas;

      expect(inside.nodes.find((n) => n.id === free.id)?.parentId).toBe(parent.id);
      expect(outside.nodes.find((n) => n.id === free.id)).toMatchObject({
        parentId: null,
        position: { x: 3, y: 4 },
      });
    });

    it('rejects a move of a node that does not exist', () => {
      expect(() => apply(canvasWith(), moveNode(uuid(), 0, 0))).toThrow(NotFoundError);
    });

    it('rejects a parent that does not exist, is not a group, or is the node itself', () => {
      const service = node();
      const other = node();
      const canvas = canvasWith([service, other]);

      expect(() => apply(canvas, moveNode(service.id, 0, 0, uuid()))).toThrow(NotFoundError);
      expect(() => apply(canvas, moveNode(service.id, 0, 0, other.id))).toThrow(
        InvalidCanvasOperationError,
      );
      expect(() => apply(canvas, moveNode(service.id, 0, 0, service.id))).toThrow(
        InvalidCanvasOperationError,
      );
    });

    it('rejects a position out of range', () => {
      const target = node();

      expect(() =>
        apply(canvasWith([target]), moveNode(target.id, 0, -CANVAS_COORDINATE_LIMIT - 1)),
      ).toThrow(InvalidCanvasOperationError);
    });

    it('rejects putting a group into one of its own descendants', () => {
      const outer = group();
      const middle = group({ parentId: outer.id });
      const inner = group({ parentId: middle.id });
      const canvas = canvasWith([outer, middle, inner]);

      expect(() => apply(canvas, moveNode(outer.id, 0, 0, inner.id))).toThrow(
        InvalidCanvasOperationError,
      );
      expect(() => apply(canvas, moveNode(outer.id, 0, 0, middle.id))).toThrow(
        InvalidCanvasOperationError,
      );
    });

    it('allows moving a group into an unrelated group', () => {
      const first = group();
      const second = group();

      const { canvas } = apply(canvasWith([first, second]), moveNode(first.id, 0, 0, second.id));

      expect(canvas.nodes.find((n) => n.id === first.id)?.parentId).toBe(second.id);
    });

    it('terminates when the stored groups already form a loop', () => {
      const first = group();
      const second = group({ parentId: first.id });
      const free = node();
      const looped = canvasWith([{ ...first, parentId: second.id }, second, free]);

      const { canvas } = apply(looped, moveNode(free.id, 0, 0, first.id));

      expect(canvas.nodes.find((n) => n.id === free.id)?.parentId).toBe(first.id);
    });
  });

  describe('node.update', () => {
    it('changes only the fields the patch names', () => {
      const target = node({ description: 'Принимает платежи', technology: 'Go' });

      const { canvas, changeset } = apply(
        canvasWith([target]),
        updateNode(target.id, { label: 'Шлюз' }),
      );

      expect(canvas.nodes[0]).toEqual({ ...target, label: 'Шлюз' });
      expect(changeset.upsertedNodes).toEqual([canvas.nodes[0]]);
    });

    it('lets the later of two edits to the same field win', () => {
      const target = node();
      const first = apply(canvasWith([target]), updateNode(target.id, { label: 'Первая правка' }));

      const second = apply(first.canvas, updateNode(target.id, { label: 'Вторая правка' }));

      expect(second.canvas.nodes[0]?.label).toBe('Вторая правка');
    });

    it('keeps both edits when two edits touch different fields', () => {
      const target = node();
      const first = apply(canvasWith([target]), updateNode(target.id, { label: 'Шлюз' }));

      const second = apply(first.canvas, updateNode(target.id, { technology: 'Kotlin' }));

      expect(second.canvas.nodes[0]).toMatchObject({ label: 'Шлюз', technology: 'Kotlin' });
    });

    it('accepts an empty description as a value, not as "absent"', () => {
      const target = node({ description: 'Было' });

      const { canvas } = apply(canvasWith([target]), updateNode(target.id, { description: '' }));

      expect(canvas.nodes[0]?.description).toBe('');
    });

    it('rejects an edit of a node that was deleted meanwhile', () => {
      const target = node();
      const deleted = apply(canvasWith([target]), {
        type: 'node.delete',
        opId: uuid(),
        nodeId: target.id,
      });

      expect(() => apply(deleted.canvas, updateNode(target.id, { label: 'Поздно' }))).toThrow(
        NotFoundError,
      );
    });

    it('turns a service into a group when the size comes with it', () => {
      const target = node();

      const { canvas } = apply(
        canvasWith([target]),
        updateNode(target.id, { kind: 'group', size: { width: 200, height: 200 } }),
      );

      expect(canvas.nodes[0]).toMatchObject({ kind: 'group', size: { width: 200, height: 200 } });
    });

    it('rejects a kind change that breaks the size rule', () => {
      const target = node();
      const container = group();

      expect(() => apply(canvasWith([target]), updateNode(target.id, { kind: 'group' }))).toThrow(
        InvalidCanvasOperationError,
      );
      expect(() =>
        apply(canvasWith([container]), updateNode(container.id, { kind: 'service' })),
      ).toThrow(InvalidCanvasOperationError);
    });

    it('rejects turning a group with nodes inside into another kind', () => {
      const container = group();
      const child = node({ parentId: container.id });

      expect(() =>
        apply(
          canvasWith([container, child]),
          updateNode(container.id, { kind: 'note', size: null }),
        ),
      ).toThrow(InvalidCanvasOperationError);
    });

    it('rejects a label that would become empty or too long', () => {
      const target = node();

      expect(() => apply(canvasWith([target]), updateNode(target.id, { label: ' ' }))).toThrow(
        InvalidCanvasOperationError,
      );
      expect(() =>
        apply(canvasWith([target]), updateNode(target.id, { label: 'a'.repeat(121) })),
      ).toThrow(InvalidCanvasOperationError);
    });
  });

  describe('node.delete', () => {
    it('removes the node, its edges and the parent of its children, and reports all of it', () => {
      const container = group({ position: { x: 500, y: 300 } });
      const child = node({ parentId: container.id });
      const other = node();
      const incoming = edge(other.id, container.id);
      const outgoing = edge(container.id, other.id);
      const unrelated = edge(child.id, other.id);
      const canvas = canvasWith([container, child, other], [incoming, outgoing, unrelated]);

      const { canvas: next, changeset } = apply(canvas, {
        type: 'node.delete',
        opId: uuid(),
        nodeId: container.id,
      });

      expect(next.nodes.map((n) => n.id)).toEqual([child.id, other.id]);
      expect(next.nodes.find((n) => n.id === child.id)?.parentId).toBeNull();
      expect(next.edges).toEqual([unrelated]);
      expect(changeset.removedNodeIds).toEqual([container.id]);
      expect(changeset.removedEdgeIds).toEqual([incoming.id, outgoing.id]);
      expect(changeset.upsertedNodes).toEqual([
        { ...child, parentId: null, position: { x: 510, y: 320 } },
      ]);
      expect(changeset.upsertedEdges).toEqual([]);
    });

    it('keeps the children where they are on the canvas: their position becomes absolute', () => {
      const outer = group({ position: { x: 1000, y: -200 } });
      const inner = group({ parentId: outer.id, position: { x: 50, y: 60 } });
      const child = node({ parentId: inner.id, position: { x: 7, y: 8 } });
      const sibling = node({ parentId: inner.id, position: { x: -30, y: 4 } });

      const { canvas } = apply(canvasWith([outer, inner, child, sibling]), {
        type: 'node.delete',
        opId: uuid(),
        nodeId: inner.id,
      });

      expect(canvas.nodes.find((n) => n.id === child.id)).toMatchObject({
        parentId: null,
        position: { x: 1057, y: -132 },
      });
      expect(canvas.nodes.find((n) => n.id === sibling.id)).toMatchObject({
        parentId: null,
        position: { x: 1020, y: -136 },
      });
    });

    it('keeps the position of a child inside the canvas bounds when the sum would leave them', () => {
      const container = group({ position: { x: 900_000, y: -900_000 } });
      const child = node({ parentId: container.id, position: { x: 500_000, y: -500_000 } });

      const { canvas } = apply(canvasWith([container, child]), {
        type: 'node.delete',
        opId: uuid(),
        nodeId: container.id,
      });

      expect(canvas.nodes.find((n) => n.id === child.id)?.position).toEqual({
        x: 1_000_000,
        y: -1_000_000,
      });
    });

    it('leaves grandchildren in their own group', () => {
      const outer = group();
      const inner = group({ parentId: outer.id });
      const leaf = node({ parentId: inner.id });

      const { canvas } = apply(canvasWith([outer, inner, leaf]), {
        type: 'node.delete',
        opId: uuid(),
        nodeId: outer.id,
      });

      expect(canvas.nodes.find((n) => n.id === inner.id)?.parentId).toBeNull();
      expect(canvas.nodes.find((n) => n.id === leaf.id)?.parentId).toBe(inner.id);
    });

    it('rejects deleting a node that does not exist', () => {
      expect(() =>
        apply(canvasWith(), { type: 'node.delete', opId: uuid(), nodeId: uuid() }),
      ).toThrow(NotFoundError);
    });
  });

  describe('edge.create', () => {
    it('adds an edge between two existing nodes', () => {
      const a = node();
      const b = node();
      const created = edge(a.id, b.id, { label: 'HTTPS' });

      const { canvas, changeset } = apply(canvasWith([a, b]), {
        type: 'edge.create',
        opId: uuid(),
        edge: created,
      });

      expect(canvas.edges).toEqual([created]);
      expect(changeset.upsertedEdges).toEqual([created]);
    });

    it('rejects an end that does not exist', () => {
      const a = node();

      expect(() =>
        apply(canvasWith([a]), { type: 'edge.create', opId: uuid(), edge: edge(a.id, uuid()) }),
      ).toThrow(NotFoundError);
      expect(() =>
        apply(canvasWith([a]), { type: 'edge.create', opId: uuid(), edge: edge(uuid(), a.id) }),
      ).toThrow(NotFoundError);
    });

    it('rejects an edge from a node to itself', () => {
      const a = node();

      expect(() =>
        apply(canvasWith([a]), { type: 'edge.create', opId: uuid(), edge: edge(a.id, a.id) }),
      ).toThrow(InvalidCanvasOperationError);
    });

    it('rejects a repeated edge id as a conflict', () => {
      const a = node();
      const b = node();
      const existing = edge(a.id, b.id);

      expect(() =>
        apply(canvasWith([a, b], [existing]), {
          type: 'edge.create',
          opId: uuid(),
          edge: existing,
        }),
      ).toThrow(VersionConflictError);
    });

    it('rejects a label over the limit', () => {
      const a = node();
      const b = node();
      const long = edge(a.id, b.id, { label: 'a'.repeat(CANVAS_EDGE_LABEL_MAX_LENGTH + 1) });

      expect(() =>
        apply(canvasWith([a, b]), { type: 'edge.create', opId: uuid(), edge: long }),
      ).toThrow(InvalidCanvasOperationError);
    });

    it('accepts the edge that fills the canvas to its limit and rejects the next one', () => {
      const a = node();
      const b = node();
      const edges = Array.from({ length: MAX_CANVAS_EDGES - 1 }, () => edge(a.id, b.id));
      const full = apply(canvasWith([a, b], edges), {
        type: 'edge.create',
        opId: uuid(),
        edge: edge(a.id, b.id),
      }).canvas;

      expect(full.edges).toHaveLength(MAX_CANVAS_EDGES);
      expect(() =>
        apply(full, { type: 'edge.create', opId: uuid(), edge: edge(a.id, b.id) }),
      ).toThrow(LimitExceededError);
    });
  });

  describe('edge.update and edge.delete', () => {
    it('changes the label of an edge', () => {
      const a = node();
      const b = node();
      const existing = edge(a.id, b.id);

      const { canvas, changeset } = apply(canvasWith([a, b], [existing]), {
        type: 'edge.update',
        opId: uuid(),
        edgeId: existing.id,
        patch: { label: 'gRPC' },
      });

      expect(canvas.edges).toEqual([{ ...existing, label: 'gRPC' }]);
      expect(changeset.upsertedEdges).toEqual(canvas.edges);
    });

    it('removes an edge and reports its id', () => {
      const a = node();
      const b = node();
      const existing = edge(a.id, b.id);

      const { canvas, changeset } = apply(canvasWith([a, b], [existing]), {
        type: 'edge.delete',
        opId: uuid(),
        edgeId: existing.id,
      });

      expect(canvas.edges).toEqual([]);
      expect(changeset.removedEdgeIds).toEqual([existing.id]);
      expect(changeset.removedNodeIds).toEqual([]);
    });

    it('rejects an update or a delete of an edge that does not exist', () => {
      expect(() =>
        apply(canvasWith(), {
          type: 'edge.update',
          opId: uuid(),
          edgeId: uuid(),
          patch: { label: 'x' },
        }),
      ).toThrow(NotFoundError);
      expect(() =>
        apply(canvasWith(), { type: 'edge.delete', opId: uuid(), edgeId: uuid() }),
      ).toThrow(NotFoundError);
    });

    it('rejects an edge label over the limit', () => {
      const a = node();
      const b = node();
      const existing = edge(a.id, b.id);

      expect(() =>
        apply(canvasWith([a, b], [existing]), {
          type: 'edge.update',
          opId: uuid(),
          edgeId: existing.id,
          patch: { label: 'a'.repeat(CANVAS_EDGE_LABEL_MAX_LENGTH + 1) },
        }),
      ).toThrow(InvalidCanvasOperationError);
    });
  });

  describe('replaceDocument', () => {
    it('swaps the whole document, raises the revision by one and announces the reset', () => {
      const old = node();
      const restored = { nodes: [node(), node()], edges: [] };

      const { canvas, events } = canvasWith([old]).replaceDocument(restored, LATER);

      expect(canvas.revision).toBe(5);
      expect(canvas.document()).toEqual(restored);
      expect(canvas.updatedAt).toBe(LATER);
      expect(events).toEqual([new CanvasResetEvent(CANVAS_ID, 5, restored.nodes, [])]);
    });
  });
});
