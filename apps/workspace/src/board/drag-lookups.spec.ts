import {
  COLUMN_BACKLOG,
  COLUMN_DOING,
  COLUMN_TODO,
  DEFAULT_COLUMNS,
  makeBoardView,
  makeCard,
} from '../test/board-fixtures';
import { normalizeBoard } from './board-state';
import { createDragLookups } from './drag-lookups';

const first = makeCard(1, COLUMN_BACKLOG, { title: 'Экспорт' });
const second = makeCard(2, COLUMN_BACKLOG, { title: 'Журнал' });
const state = normalizeBoard(makeBoardView(DEFAULT_COLUMNS, [first, second]));

describe('createDragLookups', () => {
  const { lookupCard, lookupPlace } = createDragLookups(() => state);

  it('описывает карточку: ключ, название, колонку и место', () => {
    expect(lookupCard(second.id)).toEqual({
      key: 'OMNI-2',
      title: 'Журнал',
      columnName: 'Бэклог',
      position: 2,
      total: 2,
    });
  });

  it('место над карточкой — её собственное место в колонке', () => {
    expect(lookupPlace(first.id)).toMatchObject({ columnName: 'Бэклог', position: 1, total: 2 });
  });

  it('место над колонкой — конец колонки; над пустой — первое место', () => {
    expect(lookupPlace(COLUMN_BACKLOG)).toMatchObject({
      columnName: 'Бэклог',
      position: 3,
      total: 3,
    });
    expect(lookupPlace(COLUMN_DOING)).toMatchObject({
      columnName: 'В работе',
      position: 1,
      total: 1,
    });
    expect(lookupPlace(COLUMN_TODO)).toMatchObject({ columnName: 'К работе', position: 1 });
  });

  it('о неизвестном идентификаторе и об отсутствии доски возвращает null', () => {
    expect(lookupCard('нет')).toBeNull();
    expect(lookupPlace('нет')).toBeNull();
    const empty = createDragLookups(() => undefined);
    expect(empty.lookupCard(first.id)).toBeNull();
    expect(empty.lookupPlace(COLUMN_BACKLOG)).toBeNull();
  });
});
