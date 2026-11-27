import { InvalidNameError } from '../errors/invalid-name.error.js';

/** Returns `raw` trimmed; rejects an empty result or one longer than `maxLength`. */
export function normalizeName(raw: string, maxLength: number, subject: string): string {
  const name = raw.trim();
  if (name.length === 0) {
    throw new InvalidNameError(`${subject} must not be empty.`);
  }
  if (name.length > maxLength) {
    throw new InvalidNameError(`${subject} must be at most ${String(maxLength)} characters.`);
  }
  return name;
}
