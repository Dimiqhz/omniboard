import { describe, expect, it } from 'vitest';
import { InvalidNameError } from '../errors/invalid-name.error.js';
import { normalizeChannelName } from './normalize-channel-name.js';

describe('normalizeChannelName', () => {
  it('trims the name', () => {
    expect(normalizeChannelName('  релизы ')).toBe('релизы');
  });

  it.each([
    ['empty', '   '],
    ['too long', 'x'.repeat(81)],
    ['with a line break', 'a\nb'],
    ['with NUL', 'a\u0000'],
  ])('rejects a name that is %s', (_label, name) => {
    expect(() => normalizeChannelName(name)).toThrow(InvalidNameError);
  });
});
