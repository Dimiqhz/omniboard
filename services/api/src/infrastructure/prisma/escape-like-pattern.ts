const LIKE_SPECIAL_CHARACTERS = /[\\%_]/g;

/**
 * Escapes `value` to match literally in `LIKE`/`ILIKE` with the default backslash escape: Prisma's
 * `contains` does not escape `%` and `_`.
 */
export function escapeLikePattern(value: string): string {
  return value.replace(LIKE_SPECIAL_CHARACTERS, '\\$&');
}
