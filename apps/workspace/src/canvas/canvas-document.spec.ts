import type { CanvasOperation } from '@omniboard/contracts';
import {
  BACKEND_GROUP,
  BILLING,
  GATEWAY,
  GATEWAY_TO_BILLING,
  ORDERS_DB,
  makeChangeset,
  makeDocument,
  makeEdge,
  makeGroup,
  makeNode,
  opId,
} from '../test/canvas-fixtures';
import { applyChangeset, overlayOperations } from './canvas-document';

const gateway = makeNode(GATEWAY, { label: 'Шлюз', technology: 'Nginx' });
const billing = makeNode(BILLING, { label: 'Биллинг' });
const edge = makeEdge(GATEWAY_TO_BILLING, GATEWAY, BILLING, 'REST');
const document = makeDocument([gateway, billing], [edge]);

describe('applyChangeset', () => {
  it('upserts replace a node in place and append a new one', () => {
    const renamed = { ...gateway, label: 'API-шлюз' };
    const database = makeNode(ORDERS_DB, { kind: 'database' });
    const next = applyChangeset(document, makeChangeset(1, { upsertedNodes: [renamed, database] }));
    expect(next.nodes).toEqual([renamed, billing, database]);
    expect(next.edges).toEqual([edge]);
  });

  it('removals drop nodes and edges named in the changeset', () => {
    const next = applyChangeset(
      document,
      makeChangeset(1, { removedNodeIds: [BILLING], removedEdgeIds: [GATEWAY_TO_BILLING] }),
    );
    expect(next).toEqual(makeDocument([gateway]));
  });

  it('does not mutate the document it was given', () => {
    const before = structuredClone(document);
    applyChangeset(document, makeChangeset(1, { removedNodeIds: [GATEWAY] }));
    expect(document).toEqual(before);
  });
});

describe('overlayOperations', () => {
  const update = (
    nodeId: string,
    patch: Extract<CanvasOperation, { type: 'node.update' }>['patch'],
    n: number,
  ): CanvasOperation => ({ type: 'node.update', opId: opId(n), nodeId, patch });

  it('keeps both edits when two pending operations change different fields of one node', () => {
    const shown = overlayOperations(document, [
      update(GATEWAY, { label: 'API-шлюз' }, 1),
      update(GATEWAY, { technology: 'Envoy' }, 2),
    ]);
    expect(shown.nodes[0]).toMatchObject({ label: 'API-шлюз', technology: 'Envoy' });
  });

  it('lets the later pending operation win when both change the same field', () => {
    const shown = overlayOperations(document, [
      update(GATEWAY, { label: 'Первый' }, 1),
      update(GATEWAY, { label: 'Второй' }, 2),
    ]);
    expect(shown.nodes[0]?.label).toBe('Второй');
  });

  it('skips an edit of a node that is not in the document', () => {
    expect(overlayOperations(document, [update(ORDERS_DB, { label: 'Нет такого' }, 1)])).toBe(
      document,
    );
  });

  it('creates a node and an edge to it, and ignores a duplicate create', () => {
    const database = makeNode(ORDERS_DB, { kind: 'database', label: 'Заказы' });
    const created: CanvasOperation = { type: 'node.create', opId: opId(1), node: database };
    const linked: CanvasOperation = {
      type: 'edge.create',
      opId: opId(2),
      edge: makeEdge(opId(50), BILLING, ORDERS_DB),
    };
    const shown = overlayOperations(document, [created, linked, { ...created, opId: opId(3) }]);
    expect(shown.nodes.map(({ id }) => id)).toEqual([GATEWAY, BILLING, ORDERS_DB]);
    expect(shown.edges).toHaveLength(2);
  });

  it('does not create an edge to a node that is missing', () => {
    const dangling: CanvasOperation = {
      type: 'edge.create',
      opId: opId(1),
      edge: makeEdge(opId(50), BILLING, ORDERS_DB),
    };
    expect(overlayOperations(document, [dangling])).toBe(document);
  });

  it('moves a node, attaches it to a group and detaches it with parentId null', () => {
    const group = makeGroup(BACKEND_GROUP);
    const withGroup = makeDocument([...document.nodes, group], document.edges);
    const into: CanvasOperation = {
      type: 'node.move',
      opId: opId(1),
      nodeId: BILLING,
      position: { x: 10, y: 20 },
      parentId: BACKEND_GROUP,
    };
    const out: CanvasOperation = {
      type: 'node.move',
      opId: opId(2),
      nodeId: BILLING,
      position: { x: 30, y: 40 },
      parentId: null,
    };
    const inside = overlayOperations(withGroup, [into]).nodes.find(({ id }) => id === BILLING);
    expect(inside).toMatchObject({ position: { x: 10, y: 20 }, parentId: BACKEND_GROUP });
    const outside = overlayOperations(withGroup, [into, out]).nodes.find(
      ({ id }) => id === BILLING,
    );
    expect(outside).toMatchObject({ position: { x: 30, y: 40 }, parentId: null });
  });

  it('keeps the parent when a move names no parentId', () => {
    const group = makeGroup(BACKEND_GROUP);
    const child = makeNode(ORDERS_DB, { parentId: BACKEND_GROUP });
    const move: CanvasOperation = {
      type: 'node.move',
      opId: opId(1),
      nodeId: ORDERS_DB,
      position: { x: 5, y: 5 },
    };
    const shown = overlayOperations(makeDocument([group, child]), [move]);
    expect(shown.nodes[1]).toMatchObject({ parentId: BACKEND_GROUP, position: { x: 5, y: 5 } });
  });

  it('refuses a move into a node that is not a group', () => {
    const move: CanvasOperation = {
      type: 'node.move',
      opId: opId(1),
      nodeId: BILLING,
      position: { x: 1, y: 1 },
      parentId: GATEWAY,
    };
    expect(overlayOperations(document, [move])).toBe(document);
  });

  it('deleting a node removes its edges and frees the children of a group', () => {
    const group = makeGroup(BACKEND_GROUP);
    const child = makeNode(ORDERS_DB, { parentId: BACKEND_GROUP });
    const withGroup = makeDocument(
      [group, child, gateway],
      [makeEdge(opId(60), BACKEND_GROUP, GATEWAY)],
    );
    const shown = overlayOperations(withGroup, [
      { type: 'node.delete', opId: opId(1), nodeId: BACKEND_GROUP },
    ]);
    expect(shown.nodes.map(({ id }) => id)).toEqual([ORDERS_DB, GATEWAY]);
    expect(shown.nodes[0]?.parentId).toBeNull();
    expect(shown.edges).toEqual([]);
  });

  it('deleting a group keeps its children where they are: their position becomes absolute', () => {
    const outer = makeGroup(BACKEND_GROUP, { position: { x: 1000, y: -200 } });
    const inner = makeGroup(BILLING, { parentId: BACKEND_GROUP, position: { x: 50, y: 60 } });
    const child = makeNode(ORDERS_DB, { parentId: BILLING, position: { x: 7, y: 8 } });
    const shown = overlayOperations(makeDocument([outer, inner, child]), [
      { type: 'node.delete', opId: opId(1), nodeId: BILLING },
    ]);
    expect(shown.nodes.find(({ id }) => id === ORDERS_DB)).toMatchObject({
      parentId: null,
      position: { x: 1057, y: -132 },
    });
  });

  it('deleting a group keeps the position of a child inside the canvas bounds', () => {
    const group = makeGroup(BACKEND_GROUP, { position: { x: 900_000, y: -900_000 } });
    const child = makeNode(ORDERS_DB, {
      parentId: BACKEND_GROUP,
      position: { x: 500_000, y: -500_000 },
    });
    const shown = overlayOperations(makeDocument([group, child]), [
      { type: 'node.delete', opId: opId(1), nodeId: BACKEND_GROUP },
    ]);
    expect(shown.nodes[0]?.position).toEqual({ x: 1_000_000, y: -1_000_000 });
  });

  it('updates and deletes an edge', () => {
    const relabelled = overlayOperations(document, [
      { type: 'edge.update', opId: opId(1), edgeId: GATEWAY_TO_BILLING, patch: { label: 'gRPC' } },
    ]);
    expect(relabelled.edges[0]?.label).toBe('gRPC');
    const removed = overlayOperations(document, [
      { type: 'edge.delete', opId: opId(2), edgeId: GATEWAY_TO_BILLING },
    ]);
    expect(removed.edges).toEqual([]);
  });
});
