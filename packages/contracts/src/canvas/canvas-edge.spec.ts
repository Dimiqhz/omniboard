import { describe, expect, it } from 'vitest';

import { canvasEdgeSchema } from './canvas-edge.js';
import { CANVAS_EDGE_LABEL_MAX_LENGTH } from './canvas-limits.js';

const edge = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  source: 'e3b0c442-98fc-4c14-9afb-f4c8996fb924',
  target: '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12',
  label: 'gRPC',
};

describe('canvasEdgeSchema', () => {
  it('accepts an edge, with or without a label', () => {
    expect(canvasEdgeSchema.parse(edge)).toEqual(edge);
    expect(canvasEdgeSchema.safeParse({ ...edge, label: '' }).success).toBe(true);
  });

  it('accepts a label exactly at the limit and rejects one more', () => {
    const label = 'с'.repeat(CANVAS_EDGE_LABEL_MAX_LENGTH);
    expect(canvasEdgeSchema.safeParse({ ...edge, label }).success).toBe(true);
    expect(canvasEdgeSchema.safeParse({ ...edge, label: `${label}с` }).success).toBe(false);
  });

  it('rejects U+0000 and a line feed in a label', () => {
    expect(canvasEdgeSchema.safeParse({ ...edge, label: 'a\u0000b' }).success).toBe(false);
    expect(canvasEdgeSchema.safeParse({ ...edge, label: 'a\nb' }).success).toBe(false);
  });

  it('rejects non-uuid ids and an extra field', () => {
    expect(canvasEdgeSchema.safeParse({ ...edge, source: 'a' }).success).toBe(false);
    expect(canvasEdgeSchema.safeParse({ ...edge, target: 1 }).success).toBe(false);
    expect(canvasEdgeSchema.safeParse({ ...edge, style: 'dashed' }).success).toBe(false);
  });
});
