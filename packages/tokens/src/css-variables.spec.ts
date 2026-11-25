import { describe, expect, it } from 'vitest';

import {
  InvalidTokenNameError,
  InvalidTokenValueError,
  cssVar,
  toCssVariables,
} from './css-variables.js';

describe('toCssVariables', () => {
  it('renders one declaration per token', () => {
    expect(toCssVariables({ 'space-1': '4px', 'space-2': '8px' })).toBe(
      '--ob-space-1: 4px;\n--ob-space-2: 8px;',
    );
  });

  it('joins the prefix to the name with a dash', () => {
    expect(toCssVariables({ bg: '#fff' }, 'color')).toBe('--ob-color-bg: #fff;');
  });

  it('returns an empty string for no tokens', () => {
    expect(toCssVariables({})).toBe('');
  });

  it.each(['Color', 'space_1', 'a b', 'цвет', 'a:b', '', 'a.b'])(
    'rejects the invalid token name %j',
    (name) => {
      expect(() => toCssVariables({ [name]: '1px' })).toThrow(InvalidTokenNameError);
    },
  );

  it('rejects an invalid prefix', () => {
    expect(() => toCssVariables({ bg: '#fff' }, 'Color')).toThrow(InvalidTokenNameError);
  });

  it.each(['1px; color: red', 'red } body {', 'a\nb', 'a\rb'])(
    'rejects the value %j that could break out of the declaration',
    (value) => {
      expect(() => toCssVariables({ bg: value })).toThrow(InvalidTokenValueError);
    },
  );
});

describe('cssVar', () => {
  it('references a variable by its name', () => {
    expect(cssVar('color-bg')).toBe('var(--ob-color-bg)');
  });

  it.each(['', 'Color', 'a)b', 'a b'])('rejects the invalid name %j', (name) => {
    expect(() => cssVar(name)).toThrow(InvalidTokenNameError);
  });
});
