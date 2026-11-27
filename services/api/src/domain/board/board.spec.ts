import { describe, expect, it } from 'vitest';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import { BOARD_NAME_MAX_LENGTH, Board } from './board.js';
import { BoardCreated } from './board-created.event.js';
import { BoardDeleted } from './board-deleted.event.js';
import { BoardRenamed } from './board-renamed.event.js';

const CREATED_AT = new Date('2026-11-01T10:00:00.000Z');
const LATER = new Date('2026-11-02T10:00:00.000Z');
const NEW_BOARD = { id: 'board-1', projectId: 'project-1', name: 'Спринт 12', now: CREATED_AT };

describe('Board.create', () => {
  it('creates a board with a trimmed name and emits BoardCreated', () => {
    const { board, events } = Board.create({ ...NEW_BOARD, name: '  Спринт 12  ' });

    expect(board).toMatchObject({
      id: 'board-1',
      projectId: 'project-1',
      name: 'Спринт 12',
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
    });
    expect(events).toEqual([new BoardCreated('board-1', 'project-1', 'Спринт 12')]);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', ' \t\n '],
    ['too long', 'x'.repeat(BOARD_NAME_MAX_LENGTH + 1)],
  ])('rejects a %s name', (_label, name) => {
    expect(() => Board.create({ ...NEW_BOARD, name })).toThrow(InvalidNameError);
  });

  it('accepts a name of exactly the maximum length', () => {
    const name = 'x'.repeat(BOARD_NAME_MAX_LENGTH);

    expect(Board.create({ ...NEW_BOARD, name }).board.name).toBe(name);
  });
});

describe('Board.rename', () => {
  it('returns a new board and leaves the original untouched', () => {
    const { board } = Board.create(NEW_BOARD);

    const renamed = board.rename(' Релиз ', LATER);

    expect(renamed.board).not.toBe(board);
    expect(renamed.board).toMatchObject({ name: 'Релиз', updatedAt: LATER, createdAt: CREATED_AT });
    expect(board.name).toBe('Спринт 12');
    expect(renamed.events).toEqual([new BoardRenamed('board-1', 'Релиз')]);
  });

  it('rejects an invalid name without producing a state', () => {
    const { board } = Board.create(NEW_BOARD);

    expect(() => board.rename('   ', LATER)).toThrow(InvalidNameError);
  });
});

describe('Board.delete', () => {
  it('emits BoardDeleted', () => {
    const { board } = Board.create(NEW_BOARD);

    expect(board.delete().events).toEqual([new BoardDeleted('board-1')]);
  });
});
