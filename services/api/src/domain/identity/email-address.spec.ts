import { describe, expect, it } from 'vitest';
import { InvalidEmailError } from '../errors/invalid-email.error.js';
import { EMAIL_MAX_LENGTH, normalizeEmail, parseEmail } from './email-address.js';

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Anna.Sokolova@Example.COM ')).toBe('anna.sokolova@example.com');
  });

  it('does not validate: a malformed value passes through normalized', () => {
    expect(normalizeEmail(' Not-An-Email ')).toBe('not-an-email');
  });
});

describe('parseEmail', () => {
  it('returns the normalized address', () => {
    expect(parseEmail(' Anna@Example.com ')).toBe('anna@example.com');
  });

  it.each([
    ['empty', ''],
    ['no at sign', 'anna.example.com'],
    ['two at signs', 'a@b@example.com'],
    ['no domain dot', 'anna@localhost'],
    ['empty domain label', 'anna@example..com'],
    ['trailing dot', 'anna@example.com.'],
    ['inner whitespace', 'an na@example.com'],
    ['no local part', '@example.com'],
  ])('rejects %s', (_label, value) => {
    expect(() => parseEmail(value)).toThrow(InvalidEmailError);
  });

  it('accepts an address of the maximum length and rejects one character more', () => {
    const domain = `${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(57)}.com`;
    const longest = `${'a'.repeat(EMAIL_MAX_LENGTH - domain.length - 1)}@${domain}`;
    expect(longest).toHaveLength(EMAIL_MAX_LENGTH);
    expect(parseEmail(longest)).toBe(longest);
    expect(() => parseEmail(`a${longest}`)).toThrow(InvalidEmailError);
  });
});
