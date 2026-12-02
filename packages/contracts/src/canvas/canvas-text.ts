import * as z from 'zod';

const CONTROL_CHARACTER = /\p{Cc}/u;
const CONTROL_CHARACTER_EXCEPT_NEWLINE = /[^\P{Cc}\n]/u;

/** A single-line string of at most `maxLength` characters without control characters. */
export function canvasTextSchema(maxLength: number) {
  return z
    .string()
    .max(maxLength)
    .refine((value) => !CONTROL_CHARACTER.test(value), 'Control characters are not allowed');
}

/** Multi-line text: `\n` is allowed, every other control character is rejected. */
export function canvasMultilineTextSchema(maxLength: number) {
  return z
    .string()
    .max(maxLength)
    .refine(
      (value) => !CONTROL_CHARACTER_EXCEPT_NEWLINE.test(value),
      'Control characters other than a line feed are not allowed',
    );
}

/** A required, trimmed, single-line name; control characters are checked before trimming. */
export function canvasNameSchema(maxLength: number) {
  return canvasTextSchema(maxLength).trim().min(1);
}
