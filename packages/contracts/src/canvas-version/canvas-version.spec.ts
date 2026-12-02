import { describe, expect, it } from 'vitest';

import { CANVAS_VERSION_LABEL_MAX_LENGTH, MAX_CANVAS_VERSIONS } from '../canvas/canvas-limits.js';
import { canvasVersionSchema } from './canvas-version.js';
import { canvasVersionsPageSchema } from './canvas-versions-page.js';
import { saveCanvasVersionRequestSchema } from './save-canvas-version-request.js';

const version = {
  id: '5a7c2e91-3d48-4f06-a1b7-2e9c8d40f163',
  canvasId: '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12',
  number: 3,
  label: 'Перед миграцией на очередь',
  revision: 41,
  createdBy: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  createdAt: '2026-11-27T09:30:00.000Z',
};

describe('saveCanvasVersionRequestSchema', () => {
  it('accepts a label and trims it', () => {
    expect(saveCanvasVersionRequestSchema.parse({ label: ' v1 ' })).toEqual({ label: 'v1' });
  });

  it('accepts a label exactly at the limit and rejects one more', () => {
    const label = 'в'.repeat(CANVAS_VERSION_LABEL_MAX_LENGTH);
    expect(saveCanvasVersionRequestSchema.safeParse({ label }).success).toBe(true);
    expect(saveCanvasVersionRequestSchema.safeParse({ label: `${label}в` }).success).toBe(false);
  });

  it.each(['', '  ', 'a\u0000b', 'a\nb', 'a\rb'])('rejects the label %j', (label) => {
    expect(saveCanvasVersionRequestSchema.safeParse({ label }).success).toBe(false);
  });

  it('rejects a missing label and an extra field', () => {
    expect(saveCanvasVersionRequestSchema.safeParse({}).success).toBe(false);
    expect(saveCanvasVersionRequestSchema.safeParse({ label: 'a', document: {} }).success).toBe(
      false,
    );
  });
});

describe('canvasVersionSchema', () => {
  it('accepts a version, also one without an author', () => {
    expect(canvasVersionSchema.parse(version)).toEqual(version);
    expect(canvasVersionSchema.safeParse({ ...version, createdBy: null }).success).toBe(true);
  });

  it('rejects number 0, a negative revision, a non-uuid id and an embedded document', () => {
    expect(canvasVersionSchema.safeParse({ ...version, number: 0 }).success).toBe(false);
    expect(canvasVersionSchema.safeParse({ ...version, revision: -1 }).success).toBe(false);
    expect(canvasVersionSchema.safeParse({ ...version, id: '1' }).success).toBe(false);
    expect(
      canvasVersionSchema.safeParse({ ...version, document: { nodes: [], edges: [] } }).success,
    ).toBe(false);
  });

  it('keeps the agreed versions limit', () => {
    expect(MAX_CANVAS_VERSIONS).toBe(200);
  });
});

describe('canvasVersionsPageSchema', () => {
  it('accepts a page with and without a next cursor', () => {
    expect(
      canvasVersionsPageSchema.safeParse({ items: [version], nextCursor: 'abc' }).success,
    ).toBe(true);
    expect(canvasVersionsPageSchema.safeParse({ items: [], nextCursor: null }).success).toBe(true);
  });

  it('rejects a page without nextCursor or with an invalid item', () => {
    expect(canvasVersionsPageSchema.safeParse({ items: [] }).success).toBe(false);
    expect(
      canvasVersionsPageSchema.safeParse({ items: [{ ...version, number: 0 }], nextCursor: null })
        .success,
    ).toBe(false);
  });
});
