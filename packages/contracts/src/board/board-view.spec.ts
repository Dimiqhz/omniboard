import { describe, expect, it } from 'vitest';

import { boardViewSchema } from './board-view.js';

const boardId = '0e6b3a91-4d27-4c58-9f10-8a5c2d7e3b46';
const columnId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const timestamp = '2026-11-26T10:15:30.000Z';

const baseCard = {
  id: 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45',
  boardId,
  columnId,
  title: 'Починить деплой',
  description: '',
  number: 1,
  key: 'OMNI-1',
  assigneeId: null,
  labels: [],
  rank: 'a0',
  version: 1,
  createdAt: timestamp,
  updatedAt: timestamp,
};

const view = {
  board: {
    id: boardId,
    projectId: '7c1d5e83-6a29-4b40-8e72-1f9a3c0d5b68',
    name: 'Спринт 12',
    createdAt: timestamp,
    updatedAt: timestamp,
  },
  columns: [{ id: columnId, boardId, name: 'В работе', wipLimit: 3, rank: 'a0' }],
  cards: [baseCard],
};

function omitKey(source: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source).filter(([name]) => name !== key));
}

describe('boardViewSchema', () => {
  it('accepts a board with columns and ranked, versioned cards', () => {
    expect(boardViewSchema.parse(view)).toEqual(view);
  });

  it('accepts an empty board', () => {
    expect(boardViewSchema.safeParse({ ...view, columns: [], cards: [] }).success).toBe(true);
  });

  it('accepts a column without a WIP limit', () => {
    const column = { ...view.columns[0], wipLimit: null };
    expect(boardViewSchema.safeParse({ ...view, columns: [column] }).success).toBe(true);
  });

  it('rejects a card without a version', () => {
    const card = omitKey(baseCard, 'version');
    expect(boardViewSchema.safeParse({ ...view, cards: [card] }).success).toBe(false);
  });

  it('rejects a card without a rank', () => {
    const card = omitKey(baseCard, 'rank');
    expect(boardViewSchema.safeParse({ ...view, cards: [card] }).success).toBe(false);
  });

  it('rejects a card with a zero version', () => {
    const card = { ...baseCard, version: 0 };
    expect(boardViewSchema.safeParse({ ...view, cards: [card] }).success).toBe(false);
  });

  it('rejects extra top-level keys', () => {
    expect(boardViewSchema.safeParse({ ...view, archived: [] }).success).toBe(false);
  });

  it('rejects an archivedAt field leaking into a card', () => {
    const card = { ...baseCard, archivedAt: timestamp };
    expect(boardViewSchema.safeParse({ ...view, cards: [card] }).success).toBe(false);
  });
});
