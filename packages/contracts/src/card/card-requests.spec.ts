import { describe, expect, it } from 'vitest';

import {
  CARD_DESCRIPTION_MAX_LENGTH,
  CARD_LABEL_MAX_LENGTH,
  CARD_LABELS_MAX_COUNT,
  CARD_TITLE_MAX_LENGTH,
} from './card.js';
import { createCardRequestSchema } from './create-card-request.js';
import { moveCardRequestSchema } from './move-card-request.js';
import { updateCardRequestSchema } from './update-card-request.js';

const columnId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const cardId = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';

const userId = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';

const validCreate = { columnId, title: 'Починить деплой', description: '' };

describe('createCardRequestSchema', () => {
  it('accepts a card with an empty description', () => {
    expect(createCardRequestSchema.parse(validCreate)).toEqual(validCreate);
  });

  it('accepts neighbour ids', () => {
    const body = { ...validCreate, afterCardId: cardId, beforeCardId: cardId };
    expect(createCardRequestSchema.parse(body)).toEqual(body);
  });

  it('accepts a title of exactly the maximum length', () => {
    const body = { ...validCreate, title: 'a'.repeat(CARD_TITLE_MAX_LENGTH) };
    expect(createCardRequestSchema.safeParse(body).success).toBe(true);
  });

  it('rejects a title one character over the maximum', () => {
    const body = { ...validCreate, title: 'a'.repeat(CARD_TITLE_MAX_LENGTH + 1) };
    expect(createCardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('accepts a cyrillic title of exactly the maximum length', () => {
    const body = { ...validCreate, title: 'Ё'.repeat(CARD_TITLE_MAX_LENGTH) };
    expect(createCardRequestSchema.parse(body).title).toBe(body.title);
  });

  it('keeps unicode in a title unchanged', () => {
    const title = 'Задача 🚀 日本語 é';
    expect(createCardRequestSchema.parse({ ...validCreate, title }).title).toBe(title);
  });

  it('trims the title', () => {
    const parsed = createCardRequestSchema.parse({ ...validCreate, title: '  Заголовок \n' });
    expect(parsed.title).toBe('Заголовок');
  });

  it('rejects an empty title and a whitespace-only title', () => {
    expect(createCardRequestSchema.safeParse({ ...validCreate, title: '' }).success).toBe(false);
    expect(createCardRequestSchema.safeParse({ ...validCreate, title: ' \t ' }).success).toBe(
      false,
    );
  });

  it('accepts a description of exactly the maximum length', () => {
    const body = { ...validCreate, description: 'd'.repeat(CARD_DESCRIPTION_MAX_LENGTH) };
    expect(createCardRequestSchema.safeParse(body).success).toBe(true);
  });

  it('rejects a description one character over the maximum', () => {
    const body = { ...validCreate, description: 'd'.repeat(CARD_DESCRIPTION_MAX_LENGTH + 1) };
    expect(createCardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a columnId that is not a uuid', () => {
    expect(createCardRequestSchema.safeParse({ ...validCreate, columnId: 'abc' }).success).toBe(
      false,
    );
  });

  it('rejects an afterCardId that is not a uuid', () => {
    const body = { ...validCreate, afterCardId: 'not-a-uuid' };
    expect(createCardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a missing columnId', () => {
    expect(createCardRequestSchema.safeParse({ title: 'T', description: '' }).success).toBe(false);
  });

  it('rejects extra fields such as rank and version', () => {
    expect(createCardRequestSchema.safeParse({ ...validCreate, rank: 'a0' }).success).toBe(false);
    expect(createCardRequestSchema.safeParse({ ...validCreate, version: 1 }).success).toBe(false);
  });
});

describe('createCardRequestSchema: assignee and labels', () => {
  it('accepts an assignee and labels', () => {
    const body = { ...validCreate, assigneeId: userId, labels: ['backend', 'срочно'] };
    expect(createCardRequestSchema.parse(body)).toEqual(body);
  });

  it('accepts a null assignee and no labels', () => {
    expect(createCardRequestSchema.safeParse({ ...validCreate, assigneeId: null }).success).toBe(
      true,
    );
  });

  it('rejects an assignee that is not a uuid', () => {
    expect(createCardRequestSchema.safeParse({ ...validCreate, assigneeId: 'me' }).success).toBe(
      false,
    );
  });

  it('rejects more labels than the maximum', () => {
    const labels = Array.from(
      { length: CARD_LABELS_MAX_COUNT + 1 },
      (_, index) => `l${String(index)}`,
    );
    expect(createCardRequestSchema.safeParse({ ...validCreate, labels }).success).toBe(false);
  });

  it('accepts exactly the maximum number of labels', () => {
    const labels = Array.from({ length: CARD_LABELS_MAX_COUNT }, (_, index) => `l${String(index)}`);
    expect(createCardRequestSchema.safeParse({ ...validCreate, labels }).success).toBe(true);
  });

  it('rejects a label over the maximum length and accepts one of exactly that length', () => {
    const tooLong = { ...validCreate, labels: ['a'.repeat(CARD_LABEL_MAX_LENGTH + 1)] };
    const longest = { ...validCreate, labels: ['Ж'.repeat(CARD_LABEL_MAX_LENGTH)] };
    expect(createCardRequestSchema.safeParse(tooLong).success).toBe(false);
    expect(createCardRequestSchema.safeParse(longest).success).toBe(true);
  });

  it('trims labels and rejects an empty or whitespace-only one', () => {
    expect(createCardRequestSchema.parse({ ...validCreate, labels: ['  bug '] }).labels).toEqual([
      'bug',
    ]);
    expect(createCardRequestSchema.safeParse({ ...validCreate, labels: [''] }).success).toBe(false);
    expect(createCardRequestSchema.safeParse({ ...validCreate, labels: [' \t'] }).success).toBe(
      false,
    );
  });

  it('rejects a label with U+0000', () => {
    expect(
      createCardRequestSchema.safeParse({ ...validCreate, labels: ['a\u0000b'] }).success,
    ).toBe(false);
  });

  it('rejects repeated labels, also when they differ only by surrounding spaces', () => {
    expect(
      createCardRequestSchema.safeParse({ ...validCreate, labels: ['bug', 'bug'] }).success,
    ).toBe(false);
    expect(
      createCardRequestSchema.safeParse({ ...validCreate, labels: ['bug', ' bug '] }).success,
    ).toBe(false);
  });

  it('rejects a label that is not a string', () => {
    expect(createCardRequestSchema.safeParse({ ...validCreate, labels: [1] }).success).toBe(false);
  });
});

describe('updateCardRequestSchema', () => {
  it('accepts a change of the assignee alone, a clearing of it and a clearing of the labels', () => {
    for (const change of [{ assigneeId: userId }, { assigneeId: null }, { labels: [] }]) {
      expect(updateCardRequestSchema.safeParse({ ...change, expectedVersion: 1 }).success).toBe(
        true,
      );
    }
  });

  it('keeps a null assignee distinct from a missing one', () => {
    const cleared = updateCardRequestSchema.parse({ assigneeId: null, expectedVersion: 1 });
    expect(cleared.assigneeId).toBeNull();
  });

  it('rejects invalid labels and an invalid assignee', () => {
    const duplicate = { labels: ['a', 'a'], expectedVersion: 1 };
    const notUuid = { assigneeId: 'x', expectedVersion: 1 };
    expect(updateCardRequestSchema.safeParse(duplicate).success).toBe(false);
    expect(updateCardRequestSchema.safeParse(notUuid).success).toBe(false);
  });

  it('accepts a title change with the expected version', () => {
    const body = { title: 'Новый заголовок', expectedVersion: 3 };
    expect(updateCardRequestSchema.parse(body)).toEqual(body);
  });

  it('accepts a description change to the empty string', () => {
    expect(updateCardRequestSchema.safeParse({ description: '', expectedVersion: 1 }).success).toBe(
      true,
    );
  });

  it('rejects a body without expectedVersion', () => {
    expect(updateCardRequestSchema.safeParse({ title: 'T' }).success).toBe(false);
  });

  it.each([0, -1, 1.5, '2', Number.NaN])('rejects expectedVersion %j', (expectedVersion) => {
    expect(updateCardRequestSchema.safeParse({ title: 'T', expectedVersion }).success).toBe(false);
  });

  it('rejects a body that changes nothing', () => {
    expect(updateCardRequestSchema.safeParse({ expectedVersion: 1 }).success).toBe(false);
  });

  it('rejects a title over the maximum length', () => {
    const body = { title: 'a'.repeat(CARD_TITLE_MAX_LENGTH + 1), expectedVersion: 1 };
    expect(updateCardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a whitespace-only title', () => {
    expect(updateCardRequestSchema.safeParse({ title: '  ', expectedVersion: 1 }).success).toBe(
      false,
    );
  });

  it('rejects a description over the maximum length', () => {
    const body = { description: 'd'.repeat(CARD_DESCRIPTION_MAX_LENGTH + 1), expectedVersion: 1 };
    expect(updateCardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects extra fields such as columnId', () => {
    const body = { title: 'T', expectedVersion: 1, columnId };
    expect(updateCardRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('moveCardRequestSchema', () => {
  it('accepts a move to a column without neighbours', () => {
    const body = { toColumnId: columnId, expectedVersion: 1 };
    expect(moveCardRequestSchema.parse(body)).toEqual(body);
  });

  it('accepts both neighbours', () => {
    const body = {
      toColumnId: columnId,
      afterCardId: cardId,
      beforeCardId: cardId,
      expectedVersion: 2,
    };
    expect(moveCardRequestSchema.parse(body)).toEqual(body);
  });

  it('rejects a toColumnId that is not a uuid', () => {
    expect(moveCardRequestSchema.safeParse({ toColumnId: 'x', expectedVersion: 1 }).success).toBe(
      false,
    );
  });

  it('rejects a beforeCardId that is not a uuid', () => {
    const body = { toColumnId: columnId, beforeCardId: '42', expectedVersion: 1 };
    expect(moveCardRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects a missing expectedVersion', () => {
    expect(moveCardRequestSchema.safeParse({ toColumnId: columnId }).success).toBe(false);
  });

  it('rejects expectedVersion below 1', () => {
    expect(
      moveCardRequestSchema.safeParse({ toColumnId: columnId, expectedVersion: 0 }).success,
    ).toBe(false);
  });

  it('rejects extra fields such as rank', () => {
    const body = { toColumnId: columnId, expectedVersion: 1, rank: 'a0' };
    expect(moveCardRequestSchema.safeParse(body).success).toBe(false);
  });
});
