import { formatColumnCount, isOverWipLimit, shortName } from './board-format';

describe('shortName', () => {
  it.each([
    ['Ирина Фомина', 'Ирина Ф.'],
    ['ирина  фомина', 'ирина Ф.'],
    ['Мадонна', 'Мадонна'],
    ['', ''],
  ])('«%s» → «%s»', (input, expected) => {
    expect(shortName(input)).toBe(expected);
  });
});

describe('formatColumnCount', () => {
  it('без лимита — только число, с лимитом — «n из m»', () => {
    expect(formatColumnCount(4, null)).toBe('4');
    expect(formatColumnCount(4, 5)).toBe('4 из 5');
  });
});

describe('isOverWipLimit', () => {
  it('превышение — строго больше лимита, лимита нет — никогда', () => {
    expect(isOverWipLimit(5, 5)).toBe(false);
    expect(isOverWipLimit(6, 5)).toBe(true);
    expect(isOverWipLimit(1000, null)).toBe(false);
  });
});
