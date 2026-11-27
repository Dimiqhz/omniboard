import { InvalidPositionError } from '../errors/invalid-position.error.js';

/**
 * ASCII-ascending alphabet: code-unit comparison (`<`, and `COLLATE "C"` in PostgreSQL) orders keys
 * correctly, so never compare ranks with `localeCompare`.
 */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;
const ZERO_DIGIT = DIGITS.charAt(0);
const KEY_PATTERN = /^[0-9A-Za-z]*[1-9A-Za-z]$/;

/**
 * Returns a rank strictly between `before` and `after`, where `null` means no neighbour. A rank is
 * a base-62 fraction 0.d1d2d3… written without a trailing zero digit.
 */
export function rankBetween(before: string | null, after: string | null): string {
  if (before !== null) assertValidRank(before, 'before');
  if (after !== null) assertValidRank(after, 'after');
  if (before !== null && after !== null && before >= after) {
    throw new InvalidPositionError(`Rank "${before}" must sort before "${after}".`);
  }
  return midpoint(before ?? '', after);
}

function assertValidRank(rank: string, side: 'before' | 'after'): void {
  if (!KEY_PATTERN.test(rank)) {
    throw new InvalidPositionError(`Rank "${side}" is not a valid base62 key.`);
  }
}

function digitValue(char: string | undefined): number {
  return char === undefined ? 0 : DIGITS.indexOf(char);
}

/** Requires `lower < upper` (`upper === null` is the open end 1.0); `lower` may be empty (0.0). */
function midpoint(lower: string, upper: string | null): string {
  if (upper !== null) {
    let common = 0;
    while ((lower[common] ?? ZERO_DIGIT) === upper[common]) common += 1;
    if (common > 0) {
      return upper.slice(0, common) + midpoint(lower.slice(common), upper.slice(common));
    }
  }
  const lowerDigit = digitValue(lower[0]);
  const upperDigit = upper === null ? BASE : digitValue(upper[0]);
  if (upperDigit - lowerDigit > 1) {
    return DIGITS.charAt(pickDigit(lower, upper, lowerDigit, upperDigit));
  }
  if (upper !== null && upper.length > 1) {
    return upper.slice(0, 1);
  }
  return DIGITS.charAt(lowerDigit) + midpoint(lower.slice(1), null);
}

/**
 * Picks a digit strictly between the bounds. At an open end it steps by one instead of bisecting,
 * so keys grow slowly under sequential appends or prepends.
 */
function pickDigit(
  lower: string,
  upper: string | null,
  lowerDigit: number,
  upperDigit: number,
): number {
  if (upper === null && lower !== '') return lowerDigit + 1;
  if (lower === '' && upper !== null && upperDigit > 1) return upperDigit - 1;
  return Math.round((lowerDigit + upperDigit) / 2);
}
