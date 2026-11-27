import { describe, expect, it } from 'vitest';
import { ColumnNotEmptyError } from '../errors/column-not-empty.error.js';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import { InvalidWipLimitError } from '../errors/invalid-wip-limit.error.js';
import { LimitExceededError } from '../errors/limit-exceeded.error.js';
import { WipLimitExceededError } from '../errors/wip-limit-exceeded.error.js';
import {
  COLUMN_NAME_MAX_LENGTH,
  Column,
  MAX_COLUMNS_PER_BOARD,
  WIP_LIMIT_MAX,
  WIP_LIMIT_MIN,
} from './column.js';
import { ColumnCreated } from './column-created.event.js';
import { ColumnDeleted } from './column-deleted.event.js';
import { ColumnUpdated } from './column-updated.event.js';

const NEW_COLUMN = {
  id: 'column-1',
  boardId: 'board-1',
  name: 'В работе',
  wipLimit: null,
  rank: 'V',
  columnsInBoard: 0,
};

function columnWithLimit(wipLimit: number | null): Column {
  return Column.create({ ...NEW_COLUMN, wipLimit }).column;
}

describe('Column.create', () => {
  it('creates a column with a trimmed name and emits ColumnCreated', () => {
    const { column, events } = Column.create({ ...NEW_COLUMN, name: ' В работе ' });

    expect(column).toMatchObject({
      id: 'column-1',
      boardId: 'board-1',
      name: 'В работе',
      rank: 'V',
    });
    expect(column.wipLimit).toBeNull();
    expect(events).toEqual([new ColumnCreated('board-1', 'column-1')]);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   '],
    ['too long', 'x'.repeat(COLUMN_NAME_MAX_LENGTH + 1)],
  ])('rejects a %s name', (_label, name) => {
    expect(() => Column.create({ ...NEW_COLUMN, name })).toThrow(InvalidNameError);
  });

  it.each([null, WIP_LIMIT_MIN, 5, WIP_LIMIT_MAX])('accepts the WIP limit %s', (wipLimit) => {
    expect(Column.create({ ...NEW_COLUMN, wipLimit }).column.wipLimit).toBe(wipLimit);
  });

  it.each([0, -1, WIP_LIMIT_MAX + 1, 1.5, Number.NaN])('rejects the WIP limit %s', (wipLimit) => {
    expect(() => Column.create({ ...NEW_COLUMN, wipLimit })).toThrow(InvalidWipLimitError);
  });

  it('allows the last column below the limit and rejects the next one', () => {
    expect(() =>
      Column.create({ ...NEW_COLUMN, columnsInBoard: MAX_COLUMNS_PER_BOARD - 1 }),
    ).not.toThrow();
    expect(() => Column.create({ ...NEW_COLUMN, columnsInBoard: MAX_COLUMNS_PER_BOARD })).toThrow(
      LimitExceededError,
    );
  });
});

describe('Column.update', () => {
  it('applies name, WIP limit and rank together with one event naming the fields', () => {
    const column = columnWithLimit(null);

    const updated = column.update({ name: ' Готово ', wipLimit: 3, rank: 'Z' });

    expect(updated.column).toMatchObject({ name: 'Готово', wipLimit: 3, rank: 'Z' });
    expect(column).toMatchObject({ name: 'В работе', wipLimit: null, rank: 'V' });
    expect(updated.events).toEqual([
      new ColumnUpdated('board-1', 'column-1', ['name', 'wipLimit', 'rank']),
    ]);
  });

  it('removes the WIP limit when it is set to null', () => {
    const updated = columnWithLimit(4).update({ wipLimit: null });

    expect(updated.column.wipLimit).toBeNull();
    expect(updated.events).toEqual([new ColumnUpdated('board-1', 'column-1', ['wipLimit'])]);
  });

  it('keeps fields that are not mentioned', () => {
    const updated = columnWithLimit(4).update({ name: 'Ревью' });

    expect(updated.column).toMatchObject({ name: 'Ревью', wipLimit: 4, rank: 'V' });
  });

  it('does nothing and emits nothing for an empty change', () => {
    const column = columnWithLimit(4);

    expect(column.update({})).toEqual({ column, events: [] });
  });

  it('rejects an invalid name and an out-of-range WIP limit', () => {
    const column = columnWithLimit(null);

    expect(() => column.update({ name: ' ' })).toThrow(InvalidNameError);
    expect(() => column.update({ wipLimit: 0 })).toThrow(InvalidWipLimitError);
  });
});

describe('Column.assertCanAcceptCard', () => {
  it('accepts any count when there is no limit', () => {
    expect(() => {
      columnWithLimit(null).assertCanAcceptCard(10_000);
    }).not.toThrow();
  });

  it('accepts a card while the count is below the limit', () => {
    expect(() => {
      columnWithLimit(3).assertCanAcceptCard(2);
    }).not.toThrow();
  });

  it.each([3, 4])('rejects a card when the column holds %s of 3', (count) => {
    expect(() => {
      columnWithLimit(3).assertCanAcceptCard(count);
    }).toThrow(WipLimitExceededError);
  });
});

describe('Column.delete', () => {
  it('emits ColumnDeleted for an empty column', () => {
    expect(columnWithLimit(null).delete(0).events).toEqual([
      new ColumnDeleted('board-1', 'column-1'),
    ]);
  });

  it('refuses to delete a column that still holds cards', () => {
    expect(() => columnWithLimit(null).delete(1)).toThrow(ColumnNotEmptyError);
  });
});
