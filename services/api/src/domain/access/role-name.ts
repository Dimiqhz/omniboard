const WHITESPACE_RUN = /\s+/gu;

/**
 * Normalizes a role name for comparison: Unicode compatibility form, single spaces between words,
 * case-insensitive.
 */
export function normalizeRoleName(name: string): string {
  return name.normalize('NFKC').trim().replace(WHITESPACE_RUN, ' ').toLowerCase();
}
