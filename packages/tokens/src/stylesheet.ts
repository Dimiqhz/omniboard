import { THEME_TOKENS, type ThemeTokens } from './color-tokens.js';
import { toCssVariables } from './css-variables.js';
import {
  DURATION_TOKENS,
  EASE_TOKENS,
  FONT_FAMILY_TOKENS,
  FONT_TOKENS,
  RADIUS_TOKENS,
  REDUCED_MOTION_DURATION,
  SHADOW_TOKENS,
  SIZE_TOKENS,
  SPACE_TOKENS,
} from './foundation-tokens.js';

function themeDeclarations({ color, opacity }: ThemeTokens): string {
  return [toCssVariables(color, 'color'), toCssVariables(opacity, 'opacity')].join('\n');
}

function foundationDeclarations(): string {
  return [
    toCssVariables(FONT_FAMILY_TOKENS, 'font-family'),
    toCssVariables(FONT_TOKENS, 'font'),
    toCssVariables(SPACE_TOKENS, 'space'),
    toCssVariables(RADIUS_TOKENS, 'radius'),
    toCssVariables(SIZE_TOKENS, 'size'),
    toCssVariables(DURATION_TOKENS, 'duration'),
    toCssVariables(EASE_TOKENS, 'ease'),
    toCssVariables(SHADOW_TOKENS, 'shadow'),
  ].join('\n');
}

function reducedMotionDeclarations(): string {
  const reduced = Object.fromEntries(
    Object.keys(DURATION_TOKENS).map((name) => [name, REDUCED_MOTION_DURATION]),
  );
  return toCssVariables(reduced, 'duration');
}

/**
 * Builds the full token CSS: dark theme in `:root` and `[data-theme="dark"]`, light in
 * `[data-theme="light"]`, shared values in `:root`, and no motion under `prefers-reduced-motion`.
 */
export function buildTokensStylesheet(): string {
  return [
    `:root,[data-theme="dark"] {\n${themeDeclarations(THEME_TOKENS.dark)}\n}`,
    `[data-theme="light"] {\n${themeDeclarations(THEME_TOKENS.light)}\n}`,
    `:root {\n${foundationDeclarations()}\n}`,
    `@media (prefers-reduced-motion: reduce) {\n:root {\n${reducedMotionDeclarations()}\n}\n}`,
  ].join('\n');
}
