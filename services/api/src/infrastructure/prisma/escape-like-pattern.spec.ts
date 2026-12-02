import { describe, expect, it } from 'vitest';
import { escapeLikePattern } from './escape-like-pattern.js';

describe('escapeLikePattern', () => {
  it.each([
    ['%', '\\%'],
    ['_', '\\_'],
    ['\\', '\\\\'],
    ['100%_off', '100\\%\\_off'],
    ['\\%', '\\\\\\%'],
    ['обычный текст', 'обычный текст'],
    ["o'brien", "o'brien"],
    ['', ''],
  ])('turns %j into %j', (input, expected) => {
    expect(escapeLikePattern(input)).toBe(expected);
  });
});
