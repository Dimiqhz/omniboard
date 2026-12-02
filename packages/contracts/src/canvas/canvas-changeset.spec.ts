import { describe, expect, it } from 'vitest';

import { canvasChangesetSchema } from './canvas-changeset.js';
import { MAX_CANVAS_EDGES, MAX_CANVAS_NODES } from './canvas-limits.js';

const nodeId = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
const edgeId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const changeset = {
  canvasId: '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12',
  revision: 12,
  opId: '5a7c2e91-3d48-4f06-a1b7-2e9c8d40f163',
  actorId: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  upsertedNodes: [
    {
      id: nodeId,
      kind: 'queue',
      position: { x: 0, y: 0 },
      size: null,
      label: 'Events',
      description: '',
      technology: 'Redis',
      parentId: null,
    },
  ],
  upsertedEdges: [],
  removedNodeIds: [nodeId],
  removedEdgeIds: [edgeId],
};

describe('canvasChangesetSchema', () => {
  it('accepts a changeset', () => {
    expect(canvasChangesetSchema.parse(changeset)).toEqual(changeset);
  });

  it('accepts a changeset that changes nothing in a list', () => {
    const empty = { ...changeset, upsertedNodes: [], removedNodeIds: [], removedEdgeIds: [] };
    expect(canvasChangesetSchema.safeParse(empty).success).toBe(true);
  });

  it('rejects revision 0, a negative, a fractional and a non-numeric revision', () => {
    for (const revision of [0, -1, 1.5, '3']) {
      expect(canvasChangesetSchema.safeParse({ ...changeset, revision }).success).toBe(false);
    }
  });

  it.each(['canvasId', 'opId', 'actorId'])('rejects a non-uuid %s', (field) => {
    expect(canvasChangesetSchema.safeParse({ ...changeset, [field]: 'x' }).success).toBe(false);
  });

  it.each(['upsertedNodes', 'upsertedEdges', 'removedNodeIds', 'removedEdgeIds'])(
    'rejects a changeset without %s',
    (field) => {
      const rest = Object.fromEntries(Object.entries(changeset).filter(([key]) => key !== field));
      expect(canvasChangesetSchema.safeParse(rest).success).toBe(false);
    },
  );

  it('rejects an invalid upserted node and non-uuid removed ids', () => {
    const badNode = { ...changeset.upsertedNodes[0], label: 'a\u0000b' };
    expect(
      canvasChangesetSchema.safeParse({ ...changeset, upsertedNodes: [badNode] }).success,
    ).toBe(false);
    expect(canvasChangesetSchema.safeParse({ ...changeset, removedNodeIds: ['n'] }).success).toBe(
      false,
    );
  });

  it('bounds the removed id lists', () => {
    const nodeIds = Array.from({ length: MAX_CANVAS_NODES }, () => nodeId);
    const edgeIds = Array.from({ length: MAX_CANVAS_EDGES }, () => edgeId);
    expect(
      canvasChangesetSchema.safeParse({
        ...changeset,
        removedNodeIds: nodeIds,
        removedEdgeIds: edgeIds,
      }).success,
    ).toBe(true);
    expect(
      canvasChangesetSchema.safeParse({ ...changeset, removedNodeIds: [...nodeIds, nodeId] })
        .success,
    ).toBe(false);
    expect(
      canvasChangesetSchema.safeParse({ ...changeset, removedEdgeIds: [...edgeIds, edgeId] })
        .success,
    ).toBe(false);
  });

  it('rejects an extra field', () => {
    expect(canvasChangesetSchema.safeParse({ ...changeset, operation: {} }).success).toBe(false);
  });
});
