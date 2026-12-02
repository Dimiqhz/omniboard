import { describe, expect, it } from 'vitest';

import {
  CANVAS_COORDINATE_LIMIT,
  CANVAS_NODE_DESCRIPTION_MAX_LENGTH,
  CANVAS_NODE_LABEL_MAX_LENGTH,
  CANVAS_NODE_SIZE_MAX,
  CANVAS_NODE_SIZE_MIN,
  CANVAS_NODE_TECHNOLOGY_MAX_LENGTH,
} from './canvas-limits.js';
import { CANVAS_NODE_KINDS, canvasNodeSchema } from './canvas-node.js';

const id = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
const parentId = '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12';

const node = {
  id,
  kind: 'service',
  position: { x: 120.5, y: -40 },
  size: null,
  label: 'Платёжный сервис',
  description: 'Принимает платежи\nи отправляет чеки',
  technology: 'NestJS',
  parentId: null,
};

const group = { ...node, kind: 'group', size: { width: 400, height: 300 } };

describe('canvasNodeSchema', () => {
  it('accepts a node and a group', () => {
    expect(canvasNodeSchema.parse(node)).toEqual(node);
    expect(canvasNodeSchema.parse(group)).toEqual(group);
  });

  it.each(CANVAS_NODE_KINDS.filter((kind) => kind !== 'group'))('accepts kind %s', (kind) => {
    expect(canvasNodeSchema.safeParse({ ...node, kind }).success).toBe(true);
  });

  it('accepts a node inside a group', () => {
    expect(canvasNodeSchema.safeParse({ ...node, parentId }).success).toBe(true);
  });

  it('rejects an unknown kind', () => {
    expect(canvasNodeSchema.safeParse({ ...node, kind: 'cache' }).success).toBe(false);
  });

  it('rejects a group without a size and a non-group with a size', () => {
    expect(canvasNodeSchema.safeParse({ ...group, size: null }).success).toBe(false);
    expect(canvasNodeSchema.safeParse({ ...node, size: group.size }).success).toBe(false);
  });

  it('rejects a node that is its own parent', () => {
    expect(canvasNodeSchema.safeParse({ ...node, parentId: id }).success).toBe(false);
  });

  it('rejects a non-uuid id and a non-uuid parentId', () => {
    expect(canvasNodeSchema.safeParse({ ...node, id: '1' }).success).toBe(false);
    expect(canvasNodeSchema.safeParse({ ...node, parentId: 'root' }).success).toBe(false);
  });

  it('rejects an extra field', () => {
    expect(canvasNodeSchema.safeParse({ ...node, color: 'red' }).success).toBe(false);
  });

  it('accepts coordinates exactly at the limit', () => {
    const position = { x: CANVAS_COORDINATE_LIMIT, y: -CANVAS_COORDINATE_LIMIT };
    expect(canvasNodeSchema.safeParse({ ...node, position }).success).toBe(true);
  });

  it.each([
    ['above the limit', CANVAS_COORDINATE_LIMIT + 1],
    ['below the limit', -CANVAS_COORDINATE_LIMIT - 1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a string', '5'],
  ])('rejects x %s', (_label, x) => {
    expect(canvasNodeSchema.safeParse({ ...node, position: { x, y: 0 } }).success).toBe(false);
  });

  it('bounds a group size', () => {
    const sized = (width: number, height: number) => ({ ...group, size: { width, height } });
    expect(
      canvasNodeSchema.safeParse(sized(CANVAS_NODE_SIZE_MIN, CANVAS_NODE_SIZE_MAX)).success,
    ).toBe(true);
    expect(canvasNodeSchema.safeParse(sized(CANVAS_NODE_SIZE_MIN - 1, 100)).success).toBe(false);
    expect(canvasNodeSchema.safeParse(sized(100, CANVAS_NODE_SIZE_MAX + 1)).success).toBe(false);
  });

  it('accepts text exactly at its length limits and rejects one more', () => {
    const atLimit = {
      ...node,
      label: 'л'.repeat(CANVAS_NODE_LABEL_MAX_LENGTH),
      description: 'д'.repeat(CANVAS_NODE_DESCRIPTION_MAX_LENGTH),
      technology: 'т'.repeat(CANVAS_NODE_TECHNOLOGY_MAX_LENGTH),
    };
    expect(canvasNodeSchema.safeParse(atLimit).success).toBe(true);
    expect(canvasNodeSchema.safeParse({ ...atLimit, label: `${atLimit.label}л` }).success).toBe(
      false,
    );
    expect(
      canvasNodeSchema.safeParse({ ...atLimit, description: `${atLimit.description}д` }).success,
    ).toBe(false);
    expect(
      canvasNodeSchema.safeParse({ ...atLimit, technology: `${atLimit.technology}т` }).success,
    ).toBe(false);
  });

  it('rejects an empty or blank label', () => {
    expect(canvasNodeSchema.safeParse({ ...node, label: '' }).success).toBe(false);
    expect(canvasNodeSchema.safeParse({ ...node, label: '   ' }).success).toBe(false);
  });

  it.each(['label', 'description', 'technology'])('rejects U+0000 in %s', (field) => {
    expect(canvasNodeSchema.safeParse({ ...node, [field]: 'a\u0000b' }).success).toBe(false);
  });

  it.each(['\t', '\r', '\u001b', '\u007f', '\u0085'])(
    'rejects control character %j in a label',
    (char) => {
      expect(canvasNodeSchema.safeParse({ ...node, label: `a${char}b` }).success).toBe(false);
    },
  );

  it('rejects a line feed in a label but allows it in a description', () => {
    expect(canvasNodeSchema.safeParse({ ...node, label: 'a\nb' }).success).toBe(false);
    expect(canvasNodeSchema.safeParse({ ...node, description: 'a\nb' }).success).toBe(true);
  });

  it('rejects a carriage return in a description', () => {
    expect(canvasNodeSchema.safeParse({ ...node, description: 'a\r\nb' }).success).toBe(false);
  });

  it('keeps markup in a label as literal text', () => {
    const label = '<img src=x onerror=alert(1)>';
    expect(canvasNodeSchema.parse({ ...node, label }).label).toBe(label);
  });
});
