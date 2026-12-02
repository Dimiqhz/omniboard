import { PIPELINE_CARD_KEYS_MAX_COUNT } from '@omniboard/contracts';

/** Maximum length of text scanned. */
const MAX_SCANNED_LENGTH = 4096;
const MAX_NUMBER_DIGITS = 9;
const KEY_SEPARATOR = '-';
/** Valid project key format; any other key matches nothing. */
const PROJECT_KEY_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;
const REGEX_ESCAPE_PATTERN = /[.*+?^${}()|[\]\\]/g;

/**
 * Returns unique card keys `<PROJECT_KEY>-<n>` found in `text`, in order of first appearance, at
 * most {@link PIPELINE_CARD_KEYS_MAX_COUNT}. Matching is case-insensitive on word boundaries
 * (`XOMNI-1`, `OMNI-1a` and `OMNI-01` do not match), results use the project's casing, and it never
 * throws.
 */
export function extractCardKeys(text: string, projectKey: string): string[] {
  if (!PROJECT_KEY_PATTERN.test(projectKey)) return [];
  const escapedKey = projectKey.replace(REGEX_ESCAPE_PATTERN, '\\$&');
  const pattern = new RegExp(
    `(?<![A-Za-z0-9])${escapedKey}${KEY_SEPARATOR}([1-9][0-9]{0,${String(MAX_NUMBER_DIGITS - 1)}})(?![A-Za-z0-9])`,
    'gi',
  );
  const numbers = new Set<number>();
  for (const match of text.slice(0, MAX_SCANNED_LENGTH).matchAll(pattern)) {
    numbers.add(Number(match[1]));
    if (numbers.size === PIPELINE_CARD_KEYS_MAX_COUNT) break;
  }
  return [...numbers].map((number) => `${projectKey}${KEY_SEPARATOR}${String(number)}`);
}

/** Returns the number of a key produced by {@link extractCardKeys}: `OMNI-142` gives 142. */
export function cardNumberOfKey(key: string): number {
  return Number(key.slice(key.lastIndexOf(KEY_SEPARATOR) + 1));
}
