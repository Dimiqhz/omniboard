import { describeDurationChange, formatDuration } from './format-duration';

describe('formatDuration', () => {
  it.each([
    [null, '—'],
    [0.4, '< 1 ч'],
    [7.4, '7 ч'],
    [81.6, '3,4 дня'],
    [72, '3 дня'],
    [24, '1 день'],
    [120, '5 дней'],
    [264, '11 дней'],
  ])('%j → %s', (hours, expected) => {
    expect(formatDuration(hours)).toBe(expected);
  });
});

describe('describeDurationChange', () => {
  const label = 'прошлые 8 недель';

  it('короче прошлого периода', () => {
    expect(describeDurationChange(81.6, 96, label)).toBe('на 14 ч короче, чем за прошлые 8 недель');
    expect(describeDurationChange(81.6, 168, label)).toBe(
      'на 3,6 дня короче, чем за прошлые 8 недель',
    );
  });

  it('длиннее прошлого периода', () => {
    expect(describeDurationChange(120, 48, label)).toBe(
      'на 3 дня длиннее, чем за прошлые 8 недель',
    );
  });

  it('разница меньше 0,05 дня — «так же»', () => {
    expect(describeDurationChange(48, 48.5, label)).toBe('так же, как за прошлые 8 недель');
  });

  it.each([
    [null, 48],
    [48, null],
    [null, null],
  ])('нет данных (%j, %j) — сравнения нет', (current, previous) => {
    expect(describeDurationChange(current, previous, label)).toBeNull();
  });
});
