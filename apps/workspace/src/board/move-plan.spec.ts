import {
  BOARD_ID,
  COLUMN_BACKLOG,
  COLUMN_DOING,
  COLUMN_TODO,
  DEFAULT_COLUMNS,
  makeBoardView,
  makeCard,
} from '../test/board-fixtures';
import { normalizeBoard } from './board-state';
import { planMove } from './move-plan';

const backlog1 = makeCard(1, COLUMN_BACKLOG);
const backlog2 = makeCard(2, COLUMN_BACKLOG);
const todo1 = makeCard(3, COLUMN_TODO);
const todo2 = makeCard(4, COLUMN_TODO);
const doing1 = makeCard(5, COLUMN_DOING);

const cards = [backlog1, backlog2, todo1, todo2, doing1];
const state = normalizeBoard(makeBoardView(DEFAULT_COLUMNS, cards));
const roomyColumns = DEFAULT_COLUMNS.map((column) =>
  column.id === COLUMN_TODO ? { ...column, wipLimit: 3 } : column,
);
const roomyState = normalizeBoard(makeBoardView(roomyColumns, cards));

describe('planMove', () => {
  it('в колонку с местом даёт запрос с соседями и версией карточки', () => {
    const plan = planMove(roomyState, backlog1.id, COLUMN_TODO, 1);

    expect(plan).toEqual({
      kind: 'move',
      index: 1,
      request: {
        toColumnId: COLUMN_TODO,
        afterCardId: todo1.id,
        beforeCardId: todo2.id,
        expectedVersion: 1,
      },
    });
  });

  it('без индекса ставит в конец колонки', () => {
    const plan = planMove(state, backlog1.id, COLUMN_BACKLOG, null);

    expect(plan).toMatchObject({ kind: 'move', index: 1, request: { afterCardId: backlog2.id } });
  });

  it('в заполненную колонку отказывает до запроса, с текстом про лимит', () => {
    const plan = planMove(state, backlog1.id, COLUMN_TODO, null);

    expect(plan).toEqual({
      kind: 'blocked',
      message: 'В колонке «К работе» лимит 2: сначала освободите место.',
    });
  });

  it('в колонку с лимитом 1 и одной карточкой тоже отказывает', () => {
    expect(planMove(state, backlog1.id, COLUMN_DOING, null).kind).toBe('blocked');
  });

  it('перестановка внутри заполненной колонки лимитом не блокируется', () => {
    const plan = planMove(state, todo1.id, COLUMN_TODO, 1);

    expect(plan.kind).toBe('move');
  });

  it('то же место — ничего не делать', () => {
    expect(planMove(state, todo1.id, COLUMN_TODO, 0)).toEqual({ kind: 'noop' });
  });

  it('неизвестная карточка или колонка — ничего не делать', () => {
    expect(planMove(state, 'нет', COLUMN_TODO, 0)).toEqual({ kind: 'noop' });
    expect(planMove(state, backlog1.id, BOARD_ID, 0)).toEqual({ kind: 'noop' });
  });

  it('индекс за пределами прижимается к краям колонки', () => {
    expect(planMove(state, todo1.id, COLUMN_BACKLOG, 99)).toMatchObject({ index: 2 });
    expect(planMove(state, todo1.id, COLUMN_BACKLOG, -5)).toMatchObject({ index: 0 });
  });
});
