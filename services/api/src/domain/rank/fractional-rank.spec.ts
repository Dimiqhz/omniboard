import { describe, expect, it } from 'vitest';
import { DomainError } from '../errors/domain-error.js';
import { InvalidPositionError } from '../errors/invalid-position.error.js';
import { rankBetween } from './fractional-rank.js';

const INSERTIONS = 1000;
const MAX_KEY_LENGTH = 200;
const BASE62_KEY = /^[0-9A-Za-z]*[1-9A-Za-z]$/;

function isStrictlyAscending(ranks: readonly string[]): boolean {
  return ranks.every((rank, index) => index === 0 || (ranks[index - 1] as string) < rank);
}

function longest(ranks: readonly string[]): number {
  return Math.max(...ranks.map((rank) => rank.length));
}

describe('rankBetween', () => {
  describe('edges', () => {
    it('returns a valid key for an empty list (null, null)', () => {
      expect(rankBetween(null, null)).toMatch(BASE62_KEY);
    });

    it('returns a key below the first rank (null, x)', () => {
      const first = rankBetween(null, null);

      const result = rankBetween(null, first);

      expect(result < first).toBe(true);
      expect(result).toMatch(BASE62_KEY);
    });

    it('returns a key above the last rank (x, null)', () => {
      const last = rankBetween(null, null);

      const result = rankBetween(last, null);

      expect(result > last).toBe(true);
      expect(result).toMatch(BASE62_KEY);
    });

    it('returns a key between two neighbours', () => {
      const result = rankBetween('A', 'B');

      expect('A' < result && result < 'B').toBe(true);
    });

    it('goes below the smallest single-digit key', () => {
      const result = rankBetween(null, '1');

      expect(result < '1').toBe(true);
      expect(result).toMatch(BASE62_KEY);
    });

    it('goes above the largest single-digit key', () => {
      const result = rankBetween('z', null);

      expect(result > 'z').toBe(true);
      expect(result).toMatch(BASE62_KEY);
    });

    it('handles a lower rank that is a prefix of the upper rank', () => {
      const result = rankBetween('1', '11');

      expect('1' < result && result < '11').toBe(true);
    });

    it('handles adjacent digits with a long upper rank', () => {
      const result = rankBetween('A', 'Bz');

      expect('A' < result && result < 'Bz').toBe(true);
    });
  });

  describe('repeated insertions', () => {
    it('keeps strict order for 1000 inserts at the start', () => {
      const ranks = [rankBetween(null, null)];
      for (let i = 0; i < INSERTIONS; i += 1) {
        ranks.unshift(rankBetween(null, ranks[0] as string));
      }

      expect(isStrictlyAscending(ranks)).toBe(true);
      expect(longest(ranks)).toBeLessThanOrEqual(MAX_KEY_LENGTH);
    });

    it('keeps strict order for 1000 inserts at the end', () => {
      const ranks = [rankBetween(null, null)];
      for (let i = 0; i < INSERTIONS; i += 1) {
        ranks.push(rankBetween(ranks[ranks.length - 1] as string, null));
      }

      expect(isStrictlyAscending(ranks)).toBe(true);
      expect(longest(ranks)).toBeLessThanOrEqual(MAX_KEY_LENGTH);
    });

    it('keeps strict order for 1000 inserts right after the same neighbour', () => {
      const head = rankBetween(null, null);
      const tail = rankBetween(head, null);
      const ranks = [head, tail];
      for (let i = 0; i < INSERTIONS; i += 1) {
        ranks.splice(1, 0, rankBetween(head, ranks[1] as string));
      }

      expect(isStrictlyAscending(ranks)).toBe(true);
      expect(longest(ranks)).toBeLessThanOrEqual(MAX_KEY_LENGTH);
    });

    it('keeps strict order for 1000 inserts right before the same neighbour', () => {
      const head = rankBetween(null, null);
      const tail = rankBetween(head, null);
      const ranks = [head, tail];
      for (let i = 0; i < INSERTIONS; i += 1) {
        ranks.splice(ranks.length - 1, 0, rankBetween(ranks[ranks.length - 2] as string, tail));
      }

      expect(isStrictlyAscending(ranks)).toBe(true);
      expect(longest(ranks)).toBeLessThanOrEqual(MAX_KEY_LENGTH);
    });

    it('keeps order for pseudo-random insert positions', () => {
      let seed = 42;
      const nextIndex = (bound: number): number => {
        seed = (seed * 1664525 + 1013904223) % 2 ** 32;
        return seed % bound;
      };
      const ranks: string[] = [];
      for (let i = 0; i < INSERTIONS; i += 1) {
        const index = nextIndex(ranks.length + 1);
        ranks.splice(index, 0, rankBetween(ranks[index - 1] ?? null, ranks[index] ?? null));
      }

      expect(isStrictlyAscending(ranks)).toBe(true);
    });

    it('orders by code units, as COLLATE "C" does', () => {
      const result = rankBetween('Z', 'a');

      expect('Z' < result && result < 'a').toBe(true);
    });
  });

  describe('invalid input', () => {
    it.each([
      ['equal ranks', 'B', 'B'],
      ['reversed ranks', 'C', 'B'],
      ['reversed ranks of different length', 'B1', 'B'],
    ])('rejects %s', (_name, before, after) => {
      expect(() => rankBetween(before, after)).toThrow(InvalidPositionError);
    });

    it.each([
      ['empty string', ''],
      ['trailing zero', 'A0'],
      ['non-base62 character', 'A-'],
      ['whitespace', ' '],
    ])('rejects a malformed rank: %s', (_name, rank) => {
      expect(() => rankBetween(rank, null)).toThrow(InvalidPositionError);
      expect(() => rankBetween(null, rank)).toThrow(InvalidPositionError);
    });

    it('throws a typed domain error with a stable code', () => {
      let caught: unknown;
      try {
        rankBetween('B', 'A');
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(DomainError);
      expect(caught).toMatchObject({ code: 'INVALID_POSITION', name: 'InvalidPositionError' });
    });
  });
});
