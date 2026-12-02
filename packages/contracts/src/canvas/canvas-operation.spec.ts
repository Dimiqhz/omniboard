import { describe, expect, it } from 'vitest';

import { CANVAS_OPERATION_TYPES, canvasOperationSchema } from './canvas-operation.js';

const opId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const nodeId = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
const otherId = '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12';

const node = {
  id: nodeId,
  kind: 'service',
  position: { x: 1, y: 2 },
  size: null,
  label: 'API',
  description: '',
  technology: '',
  parentId: null,
};
const edge = { id: otherId, source: nodeId, target: otherId, label: 'HTTP' };

const validOperations = {
  'node.create': { type: 'node.create', opId, node },
  'node.move': { type: 'node.move', opId, nodeId, position: { x: 5, y: 6 } },
  'node.update': { type: 'node.update', opId, nodeId, patch: { label: 'Gateway' } },
  'node.delete': { type: 'node.delete', opId, nodeId },
  'edge.create': { type: 'edge.create', opId, edge },
  'edge.update': { type: 'edge.update', opId, edgeId: otherId, patch: { label: 'gRPC' } },
  'edge.delete': { type: 'edge.delete', opId, edgeId: otherId },
} as const;

describe('canvasOperationSchema', () => {
  it('has a valid example for every operation type', () => {
    expect(Object.keys(validOperations).sort()).toEqual([...CANVAS_OPERATION_TYPES].sort());
  });

  for (const type of CANVAS_OPERATION_TYPES) {
    describe(type, () => {
      const valid = validOperations[type];

      it('accepts a valid operation', () => {
        expect(canvasOperationSchema.parse(valid)).toEqual(valid);
      });

      it('rejects a missing or non-uuid opId', () => {
        const withoutOpId = Object.fromEntries(
          Object.entries(valid).filter(([key]) => key !== 'opId'),
        );
        expect(canvasOperationSchema.safeParse(withoutOpId).success).toBe(false);
        expect(canvasOperationSchema.safeParse({ ...valid, opId: 'op-1' }).success).toBe(false);
      });

      it('rejects an extra field', () => {
        expect(canvasOperationSchema.safeParse({ ...valid, extra: true }).success).toBe(false);
      });
    });
  }

  it('rejects an unknown type and a missing type', () => {
    expect(canvasOperationSchema.safeParse({ type: 'canvas.drop', opId }).success).toBe(false);
    expect(canvasOperationSchema.safeParse({ opId, nodeId }).success).toBe(false);
  });

  it('rejects node.create with an invalid node', () => {
    const create = (patch: object) => ({ type: 'node.create', opId, node: { ...node, ...patch } });
    expect(canvasOperationSchema.safeParse(create({ label: 'a\u0000b' })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(create({ kind: 'group' })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(create({ id: 'n' })).success).toBe(false);
  });

  it('rejects node.move with a position out of range', () => {
    const move = { ...validOperations['node.move'], position: { x: 1_000_001, y: 0 } };
    expect(canvasOperationSchema.safeParse(move).success).toBe(false);
  });

  it('accepts node.move with a parent, with null and without parentId', () => {
    const move = validOperations['node.move'];
    expect(canvasOperationSchema.safeParse({ ...move, parentId: otherId }).success).toBe(true);
    expect(canvasOperationSchema.safeParse({ ...move, parentId: null }).success).toBe(true);
    expect(canvasOperationSchema.safeParse(move).success).toBe(true);
    expect(canvasOperationSchema.safeParse({ ...move, parentId: 'x' }).success).toBe(false);
  });

  it('accepts a node.update patch with any single field and with all of them', () => {
    const update = (patch: object) => ({ type: 'node.update', opId, nodeId, patch });
    for (const patch of [
      { label: 'A' },
      { description: 'a\nb' },
      { technology: 'Go' },
      { kind: 'queue' },
      { size: { width: 200, height: 100 } },
      { size: null },
    ]) {
      expect(canvasOperationSchema.safeParse(update(patch)).success).toBe(true);
    }
    const all = {
      label: 'A',
      description: 'd',
      technology: 'Go',
      kind: 'group',
      size: { width: 200, height: 100 },
    };
    expect(canvasOperationSchema.safeParse(update(all)).success).toBe(true);
  });

  it('rejects an empty node.update patch', () => {
    const update = { type: 'node.update', opId, nodeId, patch: {} };
    expect(canvasOperationSchema.safeParse(update).success).toBe(false);
  });

  it('rejects node.update patch fields that are not patchable or not valid', () => {
    const update = (patch: object) => ({ type: 'node.update', opId, nodeId, patch });
    expect(canvasOperationSchema.safeParse(update({ position: { x: 0, y: 0 } })).success).toBe(
      false,
    );
    expect(canvasOperationSchema.safeParse(update({ id: otherId })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(update({ parentId: otherId })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(update({ label: '' })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(update({ label: 'x'.repeat(121) })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(update({ description: 'a\u0000b' })).success).toBe(
      false,
    );
    expect(canvasOperationSchema.safeParse(update({ kind: 'cache' })).success).toBe(false);
  });

  it('rejects an edge.update patch without a label, with an extra field or with U+0000', () => {
    const update = (patch: object) => ({ type: 'edge.update', opId, edgeId: otherId, patch });
    expect(canvasOperationSchema.safeParse(update({})).success).toBe(false);
    expect(canvasOperationSchema.safeParse(update({ label: 'a', source: nodeId })).success).toBe(
      false,
    );
    expect(canvasOperationSchema.safeParse(update({ label: 'a\u0000b' })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(update({ label: 'x'.repeat(81) })).success).toBe(false);
  });

  it('rejects edge.create with an invalid edge', () => {
    const create = (patch: object) => ({ type: 'edge.create', opId, edge: { ...edge, ...patch } });
    expect(canvasOperationSchema.safeParse(create({ source: 'a' })).success).toBe(false);
    expect(canvasOperationSchema.safeParse(create({ label: 'a\u0000b' })).success).toBe(false);
  });

  it.each([null, undefined, 'node.delete', 42, []])('rejects the non-object %j', (value) => {
    expect(canvasOperationSchema.safeParse(value).success).toBe(false);
  });
});
