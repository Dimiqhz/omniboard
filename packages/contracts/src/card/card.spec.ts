import { describe, expect, it } from 'vitest';

import { cardSchema } from './card.js';

const card = {
  id: 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45',
  boardId: '11111111-1111-4111-8111-111111111111',
  columnId: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  title: 'Починить деплой',
  description: '',
  rank: 'a0',
  number: 142,
  key: 'OMNI-142',
  assigneeId: null,
  labels: ['backend'],
  version: 1,
  createdAt: '2026-11-30T10:00:00.000Z',
  updatedAt: '2026-11-30T10:00:00.000Z',
};

describe('cardSchema', () => {
  it('accepts a card with a project-wide number, a key, no assignee and labels', () => {
    expect(cardSchema.parse(card)).toEqual(card);
  });

  it('accepts an assignee', () => {
    const assigneeId = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';
    expect(cardSchema.parse({ ...card, assigneeId }).assigneeId).toBe(assigneeId);
  });

  it.each([0, -1, 1.5, '142'])('rejects the number %j', (number) => {
    expect(cardSchema.safeParse({ ...card, number }).success).toBe(false);
  });

  it.each(['number', 'key', 'assigneeId', 'labels'])('rejects a card without %s', (field) => {
    const rest = Object.fromEntries(Object.entries(card).filter(([name]) => name !== field));
    expect(cardSchema.safeParse(rest).success).toBe(false);
  });

  it('rejects a card with repeated labels', () => {
    expect(cardSchema.safeParse({ ...card, labels: ['a', 'a'] }).success).toBe(false);
  });
});
