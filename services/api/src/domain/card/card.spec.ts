import { describe, expect, it } from 'vitest';
import { Column } from '../column/column.js';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import { LimitExceededError } from '../errors/limit-exceeded.error.js';
import { NotFoundError } from '../errors/not-found.error.js';
import { VersionConflictError } from '../errors/version-conflict.error.js';
import { WipLimitExceededError } from '../errors/wip-limit-exceeded.error.js';
import { CARD_LABEL_MAX_LENGTH, CARD_LABELS_MAX_COUNT } from './card-labels.js';
import { CARD_TITLE_MAX_LENGTH, Card, MAX_CARDS_PER_BOARD, UNNUMBERED } from './card.js';
import { CardCreated } from './card-created.event.js';
import { CardDeleted } from './card-deleted.event.js';
import { CardMoved } from './card-moved.event.js';
import { CardUpdated } from './card-updated.event.js';

const NOW = new Date('2026-11-01T10:00:00.000Z');
const LATER = new Date('2026-11-02T10:00:00.000Z');

function column(id: string, wipLimit: number | null, boardId = 'board-1'): Column {
  return Column.create({ id, boardId, name: id, wipLimit, rank: 'V', columnsInBoard: 0 }).column;
}

const TODO = column('todo', null);
const DOING = column('doing', 2);

const NEW_CARD = {
  id: 'card-1',
  title: 'Починить логин',
  description: '',
  assigneeId: null,
  labels: [],
  rank: 'V',
  now: NOW,
};

function cardIn(target: Column): Card {
  return Card.create(NEW_CARD, { column: target, cardsInColumn: 0, cardsInBoard: 0 }).card;
}

describe('Card.create', () => {
  it('creates version 1 in the column board and emits CardCreated', () => {
    const { card, events } = Card.create(
      { ...NEW_CARD, title: '  Починить логин  ', description: 'Падает на Safari' },
      { column: TODO, cardsInColumn: 0, cardsInBoard: 0 },
    );

    expect(card).toMatchObject({
      id: 'card-1',
      boardId: 'board-1',
      columnId: 'todo',
      title: 'Починить логин',
      description: 'Падает на Safari',
      rank: 'V',
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(events).toEqual([new CardCreated('board-1', 'card-1', 'todo')]);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '  '],
    ['too long', 'x'.repeat(CARD_TITLE_MAX_LENGTH + 1)],
  ])('rejects a %s title', (_label, title) => {
    expect(() =>
      Card.create({ ...NEW_CARD, title }, { column: TODO, cardsInColumn: 0, cardsInBoard: 0 }),
    ).toThrow(InvalidNameError);
  });

  it('rejects the card that would exceed the board limit and accepts the one before it', () => {
    expect(() =>
      Card.create(NEW_CARD, {
        column: TODO,
        cardsInColumn: 0,
        cardsInBoard: MAX_CARDS_PER_BOARD - 1,
      }),
    ).not.toThrow();
    expect(() =>
      Card.create(NEW_CARD, { column: TODO, cardsInColumn: 0, cardsInBoard: MAX_CARDS_PER_BOARD }),
    ).toThrow(LimitExceededError);
  });

  it('rejects a card for a column that is already at its WIP limit', () => {
    expect(() =>
      Card.create(NEW_CARD, { column: DOING, cardsInColumn: 2, cardsInBoard: 2 }),
    ).toThrow(WipLimitExceededError);
  });
});

describe('Card.update', () => {
  it('changes the given fields, bumps the version and names the fields in the event', () => {
    const card = cardIn(TODO);

    const updated = card.update({ title: ' Новое имя ', description: 'Описание' }, 1, LATER);

    expect(updated.card).toMatchObject({
      title: 'Новое имя',
      description: 'Описание',
      version: 2,
      updatedAt: LATER,
      createdAt: NOW,
      columnId: 'todo',
      rank: 'V',
    });
    expect(card.version).toBe(1);
    expect(card.title).toBe('Починить логин');
    expect(updated.events).toEqual([
      new CardUpdated('board-1', 'card-1', ['title', 'description']),
    ]);
  });

  it('allows clearing the description', () => {
    const card = Card.create(
      { ...NEW_CARD, description: 'текст' },
      { column: TODO, cardsInColumn: 0, cardsInBoard: 0 },
    ).card;

    const updated = card.update({ description: '' }, 1, LATER);

    expect(updated.card.description).toBe('');
    expect(updated.events).toEqual([new CardUpdated('board-1', 'card-1', ['description'])]);
  });

  it.each([0, 2])('rejects a stale version %s', (expectedVersion) => {
    expect(() => cardIn(TODO).update({ title: 'x' }, expectedVersion, LATER)).toThrow(
      VersionConflictError,
    );
  });

  it('rejects an invalid title', () => {
    expect(() => cardIn(TODO).update({ title: ' ' }, 1, LATER)).toThrow(InvalidNameError);
  });

  it('keeps the version and emits nothing for an empty change', () => {
    const card = cardIn(TODO);

    expect(card.update({}, 1, LATER)).toEqual({ card, events: [] });
  });
});

describe('Card.move', () => {
  it('moves the card to another column with the new rank and bumps the version', () => {
    const card = cardIn(TODO);

    const moved = card.move({ column: DOING, cardsInColumn: 1 }, 'Z', 1, LATER);

    expect(moved.card).toMatchObject({
      columnId: 'doing',
      rank: 'Z',
      version: 2,
      updatedAt: LATER,
    });
    expect(card).toMatchObject({ columnId: 'todo', rank: 'V', version: 1 });
    expect(moved.events).toEqual([new CardMoved('board-1', 'card-1', 'todo', 'doing')]);
  });

  it('rejects a move into a column that is at its WIP limit', () => {
    expect(() => cardIn(TODO).move({ column: DOING, cardsInColumn: 2 }, 'Z', 1, LATER)).toThrow(
      WipLimitExceededError,
    );
  });

  it('allows reordering inside a full column and keeps the column', () => {
    const card = cardIn(DOING);

    const moved = card.move({ column: DOING, cardsInColumn: 2 }, 'a', 1, LATER);

    expect(moved.card).toMatchObject({ columnId: 'doing', rank: 'a', version: 2 });
    expect(moved.events).toEqual([new CardMoved('board-1', 'card-1', 'doing', 'doing')]);
  });

  it('allows a move into a column with a free place', () => {
    expect(() =>
      cardIn(TODO).move({ column: DOING, cardsInColumn: 1 }, 'Z', 1, LATER),
    ).not.toThrow();
  });

  it('rejects a column of another board as not found, before the version check', () => {
    const foreign = column('foreign', null, 'board-2');

    expect(() => cardIn(TODO).move({ column: foreign, cardsInColumn: 0 }, 'Z', 99, LATER)).toThrow(
      NotFoundError,
    );
  });

  it('rejects a stale version', () => {
    expect(() => cardIn(TODO).move({ column: TODO, cardsInColumn: 1 }, 'Z', 3, LATER)).toThrow(
      VersionConflictError,
    );
  });

  it('increments the version on every successive change', () => {
    const first = cardIn(TODO);
    const second = first.update({ title: 'a' }, 1, LATER).card;
    const third = second.move({ column: DOING, cardsInColumn: 0 }, 'b', 2, LATER).card;

    expect([first.version, second.version, third.version]).toEqual([1, 2, 3]);
  });
});

describe('Card.delete', () => {
  it('emits CardDeleted with the column the card was in', () => {
    expect(cardIn(TODO).delete().events).toEqual([new CardDeleted('board-1', 'card-1', 'todo')]);
  });
});

describe('Card assignee and labels', () => {
  const USER = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';
  const placement = { column: TODO, cardsInColumn: 0, cardsInBoard: 0 };

  it('is created with the assignee and the trimmed labels', () => {
    const { card } = Card.create(
      { ...NEW_CARD, assigneeId: USER, labels: [' backend ', 'срочно'] },
      placement,
    );

    expect(card).toMatchObject({ assigneeId: USER, labels: ['backend', 'срочно'] });
  });

  it('is created unnumbered, and its key is built from the project key and the number', () => {
    const { card } = Card.create(NEW_CARD, placement);
    const stored = card.withKey(142, 'OMNI');

    expect(card.number).toBe(UNNUMBERED);
    expect(stored.key).toBe('OMNI-142');
  });

  it('accepts exactly ten labels of exactly 32 characters', () => {
    const labels = Array.from({ length: CARD_LABELS_MAX_COUNT }, (_, index) =>
      String(index).padEnd(CARD_LABEL_MAX_LENGTH, 'я'),
    );

    expect(Card.create({ ...NEW_CARD, labels }, placement).card.labels).toEqual(labels);
  });

  it.each([
    ['eleven labels', Array.from({ length: CARD_LABELS_MAX_COUNT + 1 }, (_, i) => `l${String(i)}`)],
    ['a label over the limit', ['x'.repeat(CARD_LABEL_MAX_LENGTH + 1)]],
    ['a blank label', ['  ']],
    ['a repeated label', ['bug', 'bug']],
    ['labels that repeat after trimming', ['bug', ' bug ']],
    ['U+0000 in a label', ['bu\u0000g']],
  ])('refuses %s', (_label, labels) => {
    expect(() => Card.create({ ...NEW_CARD, labels }, placement)).toThrow(InvalidNameError);
    expect(() => cardIn(TODO).update({ labels }, 1, LATER)).toThrow(InvalidNameError);
  });

  it('updates the assignee and the labels and names both fields in the event', () => {
    const { card, events } = cardIn(TODO).update({ assigneeId: USER, labels: ['bug'] }, 1, LATER);

    expect(card).toMatchObject({ assigneeId: USER, labels: ['bug'], version: 2 });
    expect(events).toEqual([new CardUpdated('board-1', 'card-1', ['assigneeId', 'labels'])]);
  });

  it('clears the assignee with null and counts it as a change', () => {
    const assigned = cardIn(TODO).update({ assigneeId: USER }, 1, LATER).card;

    const { card, events } = assigned.update({ assigneeId: null }, 2, LATER);

    expect(card.assigneeId).toBeNull();
    expect(events).toEqual([new CardUpdated('board-1', 'card-1', ['assigneeId'])]);
  });

  it('keeps the assignee, the labels, the number and the project key through a move', () => {
    const stored = cardIn(TODO)
      .update({ assigneeId: USER, labels: ['bug'] }, 1, LATER)
      .card.withKey(7, 'OMNI');

    const { card } = stored.move({ column: DOING, cardsInColumn: 0 }, 'W', 2, LATER);

    expect(card).toMatchObject({
      assigneeId: USER,
      labels: ['bug'],
      number: 7,
      projectKey: 'OMNI',
    });
  });
});
