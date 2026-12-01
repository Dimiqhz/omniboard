import { InvalidNameError } from '../errors/invalid-name.error.js';
import { normalizeName } from '../name/normalize-name.js';

/** Mirrors `CARD_LABELS_MAX_COUNT` and `CARD_LABEL_MAX_LENGTH` in `packages/contracts`. */
export const CARD_LABELS_MAX_COUNT = 10;
export const CARD_LABEL_MAX_LENGTH = 32;
const CARD_LABEL_SUBJECT = 'Card label';

/**
 * Normalizes card labels for storage: trimmed, 1–32 characters, no U+0000 (PostgreSQL rejects it in
 * text), at most 10, no duplicates. The domain enforces this for all callers, not only the HTTP
 * boundary.
 */
export function normalizeLabels(raw: readonly string[]): readonly string[] {
  if (raw.length > CARD_LABELS_MAX_COUNT) {
    throw new InvalidNameError(`A card has at most ${String(CARD_LABELS_MAX_COUNT)} labels.`);
  }
  const labels = raw.map((label) => {
    if (label.includes('\u0000')) throw new InvalidNameError('Card label must not contain U+0000.');
    return normalizeName(label, CARD_LABEL_MAX_LENGTH, CARD_LABEL_SUBJECT);
  });
  if (new Set(labels).size !== labels.length) {
    throw new InvalidNameError('Card labels must not repeat.');
  }
  return labels;
}
