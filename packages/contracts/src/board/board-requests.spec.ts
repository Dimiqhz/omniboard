import { describe, expect, it } from 'vitest';

import { BOARD_NAME_MAX_LENGTH } from './board.js';
import { createBoardRequestSchema } from './create-board-request.js';
import { updateBoardRequestSchema } from './update-board-request.js';

describe.each([
  ['createBoardRequestSchema', createBoardRequestSchema],
  ['updateBoardRequestSchema', updateBoardRequestSchema],
])('%s', (_name, schema) => {
  it('accepts a name of one character', () => {
    expect(schema.safeParse({ name: 'A' }).success).toBe(true);
  });

  it('accepts a name of exactly the maximum length', () => {
    expect(schema.safeParse({ name: 'a'.repeat(BOARD_NAME_MAX_LENGTH) }).success).toBe(true);
  });

  it('rejects a name one character over the maximum', () => {
    expect(schema.safeParse({ name: 'a'.repeat(BOARD_NAME_MAX_LENGTH + 1) }).success).toBe(false);
  });

  it('rejects an empty name', () => {
    expect(schema.safeParse({ name: '' }).success).toBe(false);
  });

  it('rejects a whitespace-only name', () => {
    expect(schema.safeParse({ name: '   ' }).success).toBe(false);
  });

  it('trims the name', () => {
    expect(schema.parse({ name: '  Спринт 12  ' })).toEqual({ name: 'Спринт 12' });
  });

  it('rejects a missing name', () => {
    expect(schema.safeParse({}).success).toBe(false);
  });

  it('rejects a non-string name', () => {
    expect(schema.safeParse({ name: 5 }).success).toBe(false);
  });

  it('rejects extra fields', () => {
    expect(schema.safeParse({ name: 'Доска', projectId: crypto.randomUUID() }).success).toBe(false);
  });
});
