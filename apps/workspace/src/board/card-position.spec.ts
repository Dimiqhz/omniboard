import { COLUMN_BACKLOG, DEFAULT_COLUMNS, makeColumn } from '../test/board-fixtures';
import { checkWipLimit, neighboursAt, resolveDrop } from './card-position';

const LAYOUT = { a: ['c1', 'c2', 'c3'], b: ['c4', 'c5'], empty: [] as string[] };

describe('checkWipLimit', () => {
  it('пускает карточку в колонку без лимита', () => {
    expect(checkWipLimit(makeColumn(COLUMN_BACKLOG, 'Бэклог', 'a', null), 500)).toEqual({
      allowed: true,
    });
  });

  it('пускает, пока карточек меньше лимита', () => {
    const column = DEFAULT_COLUMNS[1];
    expect(column && checkWipLimit(column, 1)).toEqual({ allowed: true });
  });

  it('отказывает на лимите и называет колонку и число', () => {
    const column = DEFAULT_COLUMNS[1];
    const verdict = column && checkWipLimit(column, 2);
    expect(verdict).toEqual({
      allowed: false,
      message: 'В колонке «К работе» лимит 2: сначала освободите место.',
    });
  });
});

describe('neighboursAt', () => {
  it('в середине даёт обоих соседей', () => {
    expect(neighboursAt(['x', 'y', 'z'], 1)).toEqual({ afterCardId: 'x', beforeCardId: 'y' });
  });

  it('в начале даёт только следующего, в конце — только предыдущего', () => {
    expect(neighboursAt(['x', 'y'], 0)).toEqual({ beforeCardId: 'x' });
    expect(neighboursAt(['x', 'y'], 2)).toEqual({ afterCardId: 'y' });
  });

  it('в пустой колонке соседей нет', () => {
    expect(neighboursAt([], 0)).toEqual({});
  });
});

describe('resolveDrop', () => {
  it('на карточку другой колонки встаёт перед ней', () => {
    expect(resolveDrop(LAYOUT, 'c1', 'c5')).toEqual({ columnId: 'b', index: 1 });
  });

  it('на колонку встаёт в конец, в том числе в пустую', () => {
    expect(resolveDrop(LAYOUT, 'c1', 'b')).toEqual({ columnId: 'b', index: 2 });
    expect(resolveDrop(LAYOUT, 'c1', 'empty')).toEqual({ columnId: 'empty', index: 0 });
  });

  it('вниз по своей колонке встаёт после карточки, вверх — перед ней', () => {
    expect(resolveDrop(LAYOUT, 'c1', 'c3')).toEqual({ columnId: 'a', index: 2 });
    expect(resolveDrop(LAYOUT, 'c3', 'c1')).toEqual({ columnId: 'a', index: 0 });
  });

  it('возвращает null, если место не изменилось', () => {
    expect(resolveDrop(LAYOUT, 'c2', 'c2')).toBeNull();
    expect(resolveDrop(LAYOUT, 'c1', 'c2')).toEqual({ columnId: 'a', index: 1 });
    expect(resolveDrop(LAYOUT, 'c3', 'a')).toBeNull();
  });

  it('возвращает null для неизвестной карточки или цели', () => {
    expect(resolveDrop(LAYOUT, 'нет', 'a')).toBeNull();
    expect(resolveDrop(LAYOUT, 'c1', 'нет')).toBeNull();
  });
});
