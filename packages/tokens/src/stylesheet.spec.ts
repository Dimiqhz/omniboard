import { describe, expect, it } from 'vitest';

import { COLOR_NAMES, THEME_TOKENS } from './color-tokens.js';
import { DURATION_TOKENS, SHADOW_TOKENS } from './foundation-tokens.js';
import { buildTokensStylesheet } from './stylesheet.js';
import { THEMES } from './theme.js';

const HEX_COLOR = /^#[0-9A-F]{6}$/;

function ruleBody(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no rule for ${selector}`);
  return css.slice(css.indexOf('{', start) + 1, css.indexOf('\n}', start));
}

describe('theme tokens', () => {
  it('defines the same keys in every theme', () => {
    const [first, ...rest] = THEMES.map((theme) => THEME_TOKENS[theme]);
    for (const other of rest) {
      expect(Object.keys(other.color).sort()).toEqual(Object.keys(first?.color ?? {}).sort());
      expect(Object.keys(other.opacity).sort()).toEqual(Object.keys(first?.opacity ?? {}).sort());
    }
    expect(Object.keys(THEME_TOKENS.dark.color).sort()).toEqual([...COLOR_NAMES].sort());
  });

  it.each(THEMES)('keeps every %s color a six-digit hex', (theme) => {
    for (const value of Object.values(THEME_TOKENS[theme].color)) {
      expect(value).toMatch(HEX_COLOR);
    }
  });
});

describe('buildTokensStylesheet', () => {
  const css = buildTokensStylesheet();

  it('puts the dark theme in :root and [data-theme="dark"], the light one in [data-theme="light"]', () => {
    expect(ruleBody(css, ':root,[data-theme="dark"]')).toContain('--ob-color-bg-page: #0B0D10;');
    expect(ruleBody(css, '[data-theme="light"]')).toContain('--ob-color-bg-page: #E6E4DD;');
  });

  it('declares every color and the scrim opacity in both themes', () => {
    for (const selector of [':root,[data-theme="dark"]', '[data-theme="light"]']) {
      const body = ruleBody(css, selector);
      for (const name of COLOR_NAMES) expect(body).toContain(`--ob-color-${name}:`);
      expect(body).toContain('--ob-opacity-scrim:');
    }
  });

  it('declares typography, spacing, radii, sizes, motion and shadows once', () => {
    for (const name of [
      '--ob-font-body:',
      '--ob-font-family-mono:',
      '--ob-space-8: 8px;',
      '--ob-radius-2: 4px;',
      '--ob-size-sidebar:',
      '--ob-duration-fast: 120ms;',
      '--ob-ease-move: cubic-bezier(.2,0,0,1);',
      '--ob-shadow-marker:',
    ]) {
      expect(css.split(name)).toHaveLength(2);
    }
  });

  it('zeroes every duration under prefers-reduced-motion', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    for (const name of Object.keys(DURATION_TOKENS)) {
      expect(reduced).toContain(`--ob-duration-${name}: 0.01ms;`);
    }
  });

  it('only references color variables that the themes define', () => {
    const defined = new Set(COLOR_NAMES.map((name) => `--ob-color-${name}`));
    for (const value of Object.values(SHADOW_TOKENS)) {
      for (const [, reference] of value.matchAll(/var\((--ob-color-[a-z-]+)\)/g)) {
        expect(defined.has(reference ?? '')).toBe(true);
      }
    }
  });
});
