import { makeCard, MEMBER_ANNA, uuid } from '../test/board-fixtures';
import {
  hasActiveFilters,
  matchesFilters,
  NO_FILTERS,
  parseFilters,
  SEARCH_QUERY_MAX_LENGTH,
  serializeFilters,
} from './board-filters';

describe('parseFilters и serializeFilters', () => {
  it('без параметров фильтров нет', () => {
    expect(parseFilters('')).toEqual(NO_FILTERS);
    expect(serializeFilters(NO_FILTERS)).toBe('');
  });

  it('читает исполнителя, метку и поиск и записывает обратно', () => {
    const filters = { assigneeId: MEMBER_ANNA, label: 'api', query: 'отчёт CSV' };
    const search = serializeFilters(filters);

    expect(parseFilters(search)).toEqual(filters);
  });

  it('отбрасывает исполнителя не в формате UUID и слишком длинную метку', () => {
    const search = `?assignee=1%20OR%201%3D1&label=${'я'.repeat(33)}`;

    expect(parseFilters(search)).toEqual(NO_FILTERS);
  });

  it('обрезает поиск до предела', () => {
    const search = `?q=${'а'.repeat(SEARCH_QUERY_MAX_LENGTH + 50)}`;

    expect(parseFilters(search).query).toHaveLength(SEARCH_QUERY_MAX_LENGTH);
  });

  it('пустой поиск из пробелов не считается фильтром', () => {
    expect(hasActiveFilters({ ...NO_FILTERS, query: '   ' })).toBe(false);
    expect(hasActiveFilters({ ...NO_FILTERS, label: 'ui' })).toBe(true);
  });
});

describe('matchesFilters', () => {
  const card = makeCard(7, uuid(11), {
    title: 'Экспорт отчёта в CSV',
    assigneeId: MEMBER_ANNA,
    labels: ['api', 'metrics'],
  });

  it('без фильтров пропускает всё', () => {
    expect(matchesFilters(card, NO_FILTERS)).toBe(true);
  });

  it.each([
    [{ assigneeId: MEMBER_ANNA }, true],
    [{ assigneeId: uuid(99) }, false],
    [{ label: 'api' }, true],
    [{ label: 'ui' }, false],
    [{ query: 'отчёта' }, true],
    [{ query: 'ЭКСПОРТ' }, true],
    [{ query: 'omni-7' }, true],
    [{ query: 'нет такого' }, false],
  ])('фильтр %j даёт %s', (patch, expected) => {
    expect(matchesFilters(card, { ...NO_FILTERS, ...patch })).toBe(expected);
  });

  it('условия складываются через «и»', () => {
    expect(matchesFilters(card, { assigneeId: MEMBER_ANNA, label: 'api', query: 'csv' })).toBe(
      true,
    );
    expect(matchesFilters(card, { assigneeId: MEMBER_ANNA, label: 'ui', query: 'csv' })).toBe(
      false,
    );
  });
});
