import { describe, expect, it } from 'vitest';

import { DEFAULT_THEME, THEME_STORAGE_KEY, THEMES, parseTheme } from './theme.js';

describe('parseTheme', () => {
  it.each(THEMES)('accepts the theme %s', (theme) => {
    expect(parseTheme(theme)).toBe(theme);
  });

  it.each([null, undefined, '', 'Dark', 'auto', 'light ', 1, {}])(
    'returns null for the unknown value %j',
    (value) => {
      expect(parseTheme(value)).toBeNull();
    },
  );
});

describe('theme constants', () => {
  it('uses the key of the prototype and the dark theme by default', () => {
    expect(THEME_STORAGE_KEY).toBe('ob-theme');
    expect(DEFAULT_THEME).toBe('dark');
  });
});
