import { type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ValidationFailedException } from './validation-failed.exception.js';

const ROOT_FIELD = '(root)';
const MAX_REPORTED_FIELDS = 20;
const MAX_FIELD_PATH_LENGTH = 100;

function fieldPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) return ROOT_FIELD;
  return path.map(String).join('.').slice(0, MAX_FIELD_PATH_LENGTH);
}

/**
 * Validates a body, param or query value with an `@omniboard/contracts` schema and returns the
 * parsed value. On failure only invalid field paths are reported, never messages or submitted
 * values.
 */
export class ZodValidationPipe<Schema extends z.ZodType> implements PipeTransform<
  unknown,
  z.output<Schema>
> {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown): z.output<Schema> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;
    const fields = new Set(result.error.issues.map((issue) => fieldPath(issue.path)));
    throw new ValidationFailedException([...fields].slice(0, MAX_REPORTED_FIELDS));
  }
}
