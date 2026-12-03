import { describe, expect, it } from 'vitest';

import { THEME_TOKENS, type ColorName } from './color-tokens.js';
import { THEMES } from './theme.js';

const MIN_TEXT_CONTRAST = 4.5;
const FIELD_BACKGROUNDS: readonly ColorName[] = ['bg-base', 'bg-sunken', 'bg-raised'];

function channelLuminance(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const red = channelLuminance(Number.parseInt(hex.slice(1, 3), 16));
  const green = channelLuminance(Number.parseInt(hex.slice(3, 5), 16));
  const blue = channelLuminance(Number.parseInt(hex.slice(5, 7), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground: string, background: string): number {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

describe('placeholder contrast', () => {
  it('keeps the muted text at 4.5:1 or more on every field background in both themes', () => {
    for (const theme of THEMES) {
      const { color } = THEME_TOKENS[theme];
      for (const background of FIELD_BACKGROUNDS) {
        const ratio = contrastRatio(color['text-muted'], color[background]);
        expect(ratio, `${theme}: text-muted on ${background}`).toBeGreaterThanOrEqual(
          MIN_TEXT_CONTRAST,
        );
      }
    }
  });
});
