import { describe, expect, it } from 'vitest';
import { normalizeRoleName } from './role-name.js';

describe('normalizeRoleName', () => {
  it.each([
    ['  Аналитик ', 'аналитик'],
    ['Тех   лид', 'тех лид'],
    ['АНАЛИТИК', 'аналитик'],
    ['Tech\tLead', 'tech lead'],
    ['Ａdmin', 'admin'],
  ])('%j is compared as %j', (name, expected) => {
    expect(normalizeRoleName(name)).toBe(expected);
  });

  it('gives the same form for names that differ in case and spacing only', () => {
    expect(normalizeRoleName('Тех лид')).toBe(normalizeRoleName('  тех   ЛИД'));
  });
});
