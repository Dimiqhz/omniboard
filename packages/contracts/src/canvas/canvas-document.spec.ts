import { describe, expect, it } from 'vitest';

import { canvasDocumentSchema } from './canvas-document.js';
import { MAX_CANVAS_EDGES, MAX_CANVAS_NODES } from './canvas-limits.js';

const nodeId = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
const edgeId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

const node = {
  id: nodeId,
  kind: 'database',
  position: { x: 0, y: 0 },
  size: null,
  label: 'Orders DB',
  description: '',
  technology: 'PostgreSQL',
  parentId: null,
};
const edge = { id: edgeId, source: nodeId, target: nodeId, label: '' };

describe('canvasDocumentSchema', () => {
  it('accepts an empty document and a document with content', () => {
    expect(canvasDocumentSchema.safeParse({ nodes: [], edges: [] }).success).toBe(true);
    const document = { nodes: [node], edges: [edge] };
    expect(canvasDocumentSchema.parse(document)).toEqual(document);
  });

  it('accepts exactly MAX_CANVAS_NODES nodes and rejects one more', () => {
    const nodes = Array.from({ length: MAX_CANVAS_NODES }, () => node);
    expect(canvasDocumentSchema.safeParse({ nodes, edges: [] }).success).toBe(true);
    expect(canvasDocumentSchema.safeParse({ nodes: [...nodes, node], edges: [] }).success).toBe(
      false,
    );
  });

  it('accepts exactly MAX_CANVAS_EDGES edges and rejects one more', () => {
    const edges = Array.from({ length: MAX_CANVAS_EDGES }, () => edge);
    expect(canvasDocumentSchema.safeParse({ nodes: [], edges }).success).toBe(true);
    expect(canvasDocumentSchema.safeParse({ nodes: [], edges: [...edges, edge] }).success).toBe(
      false,
    );
  });

  it('rejects a document with an invalid node, a missing list or an extra field', () => {
    expect(
      canvasDocumentSchema.safeParse({ nodes: [{ ...node, kind: 'x' }], edges: [] }).success,
    ).toBe(false);
    expect(canvasDocumentSchema.safeParse({ nodes: [] }).success).toBe(false);
    expect(canvasDocumentSchema.safeParse({ nodes: [], edges: [], title: 'x' }).success).toBe(
      false,
    );
  });

  it('has the agreed limits', () => {
    expect(MAX_CANVAS_NODES).toBe(500);
    expect(MAX_CANVAS_EDGES).toBe(1000);
  });
});
