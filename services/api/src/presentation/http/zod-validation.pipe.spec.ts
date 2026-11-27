import { createBoardRequestSchema, moveCardRequestSchema } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ValidationFailedException } from './validation-failed.exception.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

const SUBMITTED_SECRET = 'top-secret-value-xyz';

function failureOf(run: () => unknown): ValidationFailedException {
  try {
    run();
  } catch (error) {
    if (error instanceof ValidationFailedException) return error;
    throw error;
  }
  throw new Error('expected the pipe to throw');
}

describe('ZodValidationPipe', () => {
  it('returns the parsed value when the input matches the schema', () => {
    const pipe = new ZodValidationPipe(createBoardRequestSchema);

    expect(pipe.transform({ name: 'Спринт 12' })).toEqual({ name: 'Спринт 12' });
  });

  it('lists the paths of invalid fields and never the submitted values', () => {
    const pipe = new ZodValidationPipe(moveCardRequestSchema);

    const failure = failureOf(() =>
      pipe.transform({ toColumnId: SUBMITTED_SECRET, expectedVersion: 'x', afterCardId: 5 }),
    );

    expect(failure.getStatus()).toBe(400);
    expect([...failure.fields].sort()).toEqual(['afterCardId', 'expectedVersion', 'toColumnId']);
    expect(JSON.stringify(failure.fields)).not.toContain(SUBMITTED_SECRET);
  });

  it('reports the parent path for an unknown key without echoing the key', () => {
    const pipe = new ZodValidationPipe(createBoardRequestSchema);

    const failure = failureOf(() => pipe.transform({ name: 'Доска', [SUBMITTED_SECRET]: 1 }));

    expect(failure.fields).toEqual(['(root)']);
  });

  it('reports a non-object body as the root', () => {
    const pipe = new ZodValidationPipe(createBoardRequestSchema);

    expect(failureOf(() => pipe.transform(undefined)).fields).toEqual(['(root)']);
  });

  it('caps the number of reported fields', () => {
    const fieldCount = 100;
    const wideSchema = z.object(
      Object.fromEntries(
        Array.from({ length: fieldCount }, (_, index) => [`k${String(index)}`, z.string()]),
      ),
    );
    const pipe = new ZodValidationPipe(wideSchema);

    expect(failureOf(() => pipe.transform({})).fields).toHaveLength(20);
  });
});
