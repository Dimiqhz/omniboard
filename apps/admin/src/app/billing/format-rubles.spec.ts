import { formatRubles } from './format-rubles';

/** Replaces the non-breaking spaces produced by `Intl` with regular ones for comparison. */
const plain = (text: string): string => text.replace(/\s/g, ' ');

describe('formatRubles', () => {
  it('переводит копейки в рубли с копейками и знаком ₽', () => {
    expect(plain(formatRubles(69_000))).toBe('690,00 ₽');
    expect(plain(formatRubles(5))).toBe('0,05 ₽');
    expect(plain(formatRubles(0))).toBe('0,00 ₽');
  });

  it('разделяет разряды', () => {
    expect(plain(formatRubles(129_000_00))).toBe('129 000,00 ₽');
  });
});
