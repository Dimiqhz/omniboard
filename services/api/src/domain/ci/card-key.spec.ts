import { PIPELINE_CARD_KEYS_MAX_COUNT } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { cardNumberOfKey, extractCardKeys } from './card-key.js';

describe('extractCardKeys', () => {
  it.each([
    ['feature/OMNI-142-login', ['OMNI-142']],
    ['feature/omni-142-login', ['OMNI-142']],
    ['OMNI-142: fix the login', ['OMNI-142']],
    ['fix [OMNI-142] and (omni-7)', ['OMNI-142', 'OMNI-7']],
    ['OMNI-142 OMNI-142 omni-142', ['OMNI-142']],
    ['feature_OMNI-9_x', ['OMNI-9']],
    ['Fixes OMNI-142.', ['OMNI-142']],
    ['OMNI-142\nOMNI-143', ['OMNI-142', 'OMNI-143']],
    ['OMNI-1234567890', []],
    ['OMNI-123456789', ['OMNI-123456789']],
  ])('reads %j as %j', (text, keys) => {
    expect(extractCardKeys(text, 'OMNI')).toEqual(keys);
  });

  it.each([
    'XOMNI-142',
    'OMNI-142a',
    'OMNI-0',
    'OMNI-042',
    'OMNI-',
    'OMNI142',
    'OMNI--5',
    'OMNI-1x',
    'OMNIBUS-142',
    '5OMNI-1',
    'OMNI -142',
    '',
  ])('finds nothing in %j', (text) => {
    expect(extractCardKeys(text, 'OMNI')).toEqual([]);
  });

  it('does not take a key of another project', () => {
    expect(extractCardKeys('FLOW-12 and OMNI-3', 'OMNI')).toEqual(['OMNI-3']);
  });

  it('returns the key in the case of the project', () => {
    expect(extractCardKeys('omni-5', 'Omni')).toEqual(['Omni-5']);
  });

  it('treats a project key with regex characters literally, or refuses it', () => {
    expect(extractCardKeys('AB-1 A.-1', 'A.')).toEqual([]);
    expect(extractCardKeys('A+B-1', 'A+B')).toEqual([]);
    expect(extractCardKeys('OMNI-1', '')).toEqual([]);
    expect(extractCardKeys('MY-APP-12', 'MY-APP')).toEqual(['MY-APP-12']);
  });

  it('returns at most the maximum number of keys', () => {
    const text = Array.from({ length: 50 }, (_, index) => `OMNI-${String(index + 1)}`).join(' ');
    const keys = extractCardKeys(text, 'OMNI');
    expect(keys).toHaveLength(PIPELINE_CARD_KEYS_MAX_COUNT);
    expect(keys[0]).toBe('OMNI-1');
  });

  it('ignores a key that starts beyond the scanned length', () => {
    expect(extractCardKeys(`${'x '.repeat(3000)}OMNI-1`, 'OMNI')).toEqual([]);
  });

  it('reads a long hostile input in linear time', () => {
    const started = performance.now();
    extractCardKeys('OMNI-'.repeat(200_000) + '9'.repeat(200_000), 'OMNI');
    expect(performance.now() - started).toBeLessThan(500);
  });
});

const UINT32 = 0x1_0000_0000;

/** Seeded generator (mulberry32): the same seed gives the same sequence on every machine. */
function createSeededRandom(seed: number): {
  int(min: number, max: number): number;
  pick<Item>(items: readonly Item[]): Item;
} {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / UINT32;
  };
  const int = (min: number, max: number): number => min + Math.floor(next() * (max - min + 1));
  return {
    int,
    pick: <Item>(items: readonly Item[]): Item => items[int(0, items.length - 1)] as Item,
  };
}

describe('extractCardKeys on generated input (property)', () => {
  const ALPHABET = [
    'OMNI',
    'omni',
    '-',
    '_',
    '/',
    ' ',
    '\n',
    '0',
    '1',
    '9',
    'a',
    'Z',
    '.',
    '[',
    ']',
    'é',
    '😀',
    'OMNI-',
    'omni-1',
  ];
  const RUNS = 3000;

  it('never throws and returns well-formed, distinct, bounded keys for any text', () => {
    const random = createSeededRandom(20_261_201);
    for (let run = 0; run < RUNS; run += 1) {
      const text = Array.from({ length: random.int(0, 40) }, () => random.pick(ALPHABET)).join('');
      const keys = extractCardKeys(text, 'OMNI');
      expect(keys.length).toBeLessThanOrEqual(PIPELINE_CARD_KEYS_MAX_COUNT);
      expect(new Set(keys).size).toBe(keys.length);
      for (const key of keys) {
        expect(key).toMatch(/^OMNI-[1-9][0-9]{0,8}$/);
        expect(text.toUpperCase()).toContain(key);
      }
    }
  });

  it('finds the key planted between delimiters in any generated surrounding text', () => {
    const random = createSeededRandom(7);
    const delimiters = [' ', '/', '-', '_', '\n', '[', ']', ':', ','];
    for (let run = 0; run < RUNS; run += 1) {
      const number = random.int(1, 999_999_999);
      const before = random.pick(delimiters) + random.pick(['', 'feature', 'fix']);
      const after = random.pick(['', 'x', 'login', '2']);
      const text = `${before}${random.pick(delimiters)}omni-${String(number)}${random.pick(delimiters)}${after}`;
      expect(extractCardKeys(text, 'OMNI')).toContain(`OMNI-${String(number)}`);
    }
  });
});

describe('cardNumberOfKey', () => {
  it('reads the number after the last dash', () => {
    expect(cardNumberOfKey('OMNI-142')).toBe(142);
    expect(cardNumberOfKey('MY-APP-7')).toBe(7);
  });
});
