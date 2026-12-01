import { describeCardError } from './board-errors';

function apiError(status: number, code: string) {
  return { status, data: { error: { code, message: 'x' } } };
}

describe('describeCardError', () => {
  it.each([
    [
      apiError(422, 'WIP_LIMIT_EXCEEDED'),
      'Не удалось переместить карточку: в колонке достигнут лимит.',
    ],
    [
      apiError(409, 'VERSION_CONFLICT'),
      'Не удалось переместить карточку: карточку уже изменили, данные обновлены.',
    ],
    [
      { status: 403, data: null },
      'Не удалось переместить карточку: нет прав на изменение этой доски.',
    ],
    [
      { status: 409, data: null },
      'Не удалось переместить карточку: данные изменились, попробуйте ещё раз.',
    ],
    [{ status: 422, data: null }, 'Не удалось переместить карточку: сервер не принял значения.'],
    [
      { status: 'TIMEOUT_ERROR', error: 'x' },
      'Не удалось переместить карточку: сервер не ответил вовремя.',
    ],
    [
      { status: 'FETCH_ERROR', error: 'x' },
      'Не удалось переместить карточку: нет связи с сервером.',
    ],
    [undefined, 'Не удалось переместить карточку: нет связи с сервером.'],
  ])('%j → %s', (error, expected) => {
    expect(describeCardError(error, 'move')).toBe(expected);
  });

  it('подставляет действие в начало фразы', () => {
    expect(describeCardError(undefined, 'create')).toMatch(/^Не удалось создать карточку/);
    expect(describeCardError(undefined, 'update')).toMatch(/^Не удалось сохранить карточку/);
  });
});
