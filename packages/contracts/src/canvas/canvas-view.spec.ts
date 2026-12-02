import { describe, expect, it } from 'vitest';

import { canvasesPageSchema, canvasPageQuerySchema } from './canvases-page.js';
import {
  CANVAS_NAME_MAX_LENGTH,
  CANVAS_PAGE_DEFAULT_LIMIT,
  CANVAS_PAGE_MAX_LIMIT,
} from './canvas-limits.js';
import { canvasSchema, canvasViewSchema } from './canvas-view.js';
import { createCanvasRequestSchema } from './create-canvas-request.js';

const canvas = {
  id: '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12',
  projectId: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  name: 'Архитектура платежей',
  revision: 0,
  createdAt: '2026-11-26T10:00:00.000Z',
  updatedAt: '2026-11-27T09:30:00.000Z',
};

describe('createCanvasRequestSchema', () => {
  it('accepts a name and trims it', () => {
    expect(createCanvasRequestSchema.parse({ name: '  Схема  ' })).toEqual({ name: 'Схема' });
  });

  it('accepts a name exactly at the limit and rejects one more', () => {
    const name = 'я'.repeat(CANVAS_NAME_MAX_LENGTH);
    expect(createCanvasRequestSchema.safeParse({ name }).success).toBe(true);
    expect(createCanvasRequestSchema.safeParse({ name: `${name}я` }).success).toBe(false);
  });

  it.each(['', '   ', 'a\u0000b', 'a\nb', 'a\tb', '\u0000'])('rejects the name %j', (name) => {
    expect(createCanvasRequestSchema.safeParse({ name }).success).toBe(false);
  });

  it('rejects a missing name and an extra field', () => {
    expect(createCanvasRequestSchema.safeParse({}).success).toBe(false);
    expect(createCanvasRequestSchema.safeParse({ name: 'a', revision: 5 }).success).toBe(false);
  });
});

describe('canvasSchema and canvasViewSchema', () => {
  it('accepts a canvas and a view with a document', () => {
    expect(canvasSchema.parse(canvas)).toEqual(canvas);
    const view = { canvas, document: { nodes: [], edges: [] } };
    expect(canvasViewSchema.parse(view)).toEqual(view);
  });

  it('rejects a negative revision and a view without a document', () => {
    expect(canvasSchema.safeParse({ ...canvas, revision: -1 }).success).toBe(false);
    expect(canvasViewSchema.safeParse({ canvas }).success).toBe(false);
  });
});

describe('canvasPageQuerySchema', () => {
  it('uses the default limit and coerces a query-string limit', () => {
    expect(canvasPageQuerySchema.parse({})).toEqual({ limit: CANVAS_PAGE_DEFAULT_LIMIT });
    expect(canvasPageQuerySchema.parse({ limit: '25' }).limit).toBe(25);
  });

  it.each(['0', String(CANVAS_PAGE_MAX_LIMIT + 1), '1.5', 'abc'])(
    'rejects the limit %s',
    (limit) => {
      expect(canvasPageQuerySchema.safeParse({ limit }).success).toBe(false);
    },
  );

  it('rejects an empty and an over-long cursor', () => {
    expect(canvasPageQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
    expect(canvasPageQuerySchema.safeParse({ cursor: 'c'.repeat(513) }).success).toBe(false);
  });
});

describe('canvasesPageSchema', () => {
  it('accepts a page with and without a next cursor', () => {
    expect(canvasesPageSchema.safeParse({ items: [canvas], nextCursor: 'abc' }).success).toBe(true);
    expect(canvasesPageSchema.safeParse({ items: [], nextCursor: null }).success).toBe(true);
  });

  it('rejects a page without nextCursor or with an invalid item', () => {
    expect(canvasesPageSchema.safeParse({ items: [] }).success).toBe(false);
    expect(
      canvasesPageSchema.safeParse({ items: [{ ...canvas, id: 'x' }], nextCursor: null }).success,
    ).toBe(false);
  });
});
