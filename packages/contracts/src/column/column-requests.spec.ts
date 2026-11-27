import { describe, expect, it } from 'vitest';

import { COLUMN_NAME_MAX_LENGTH, WIP_LIMIT_MAX, WIP_LIMIT_MIN } from './column.js';
import { createColumnRequestSchema } from './create-column-request.js';
import { updateColumnRequestSchema } from './update-column-request.js';

const neighbourId = '3f1c8a52-7d4e-4b9a-8c61-2e5d9f0a7b34';

describe('createColumnRequestSchema', () => {
  it('accepts a name with a null limit', () => {
    expect(createColumnRequestSchema.safeParse({ name: 'В работе', wipLimit: null }).success).toBe(
      true,
    );
  });

  it('accepts an optional afterColumnId', () => {
    const body = { name: 'Готово', wipLimit: 5, afterColumnId: neighbourId };
    expect(createColumnRequestSchema.parse(body)).toEqual(body);
  });

  it('accepts a name of exactly the maximum length', () => {
    const body = { name: 'я'.repeat(COLUMN_NAME_MAX_LENGTH), wipLimit: null };
    expect(createColumnRequestSchema.safeParse(body).success).toBe(true);
  });

  it('rejects a name one character over the maximum', () => {
    const body = { name: 'я'.repeat(COLUMN_NAME_MAX_LENGTH + 1), wipLimit: null };
    expect(createColumnRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects an empty name', () => {
    expect(createColumnRequestSchema.safeParse({ name: '', wipLimit: null }).success).toBe(false);
  });

  it.each([WIP_LIMIT_MIN, WIP_LIMIT_MAX])('accepts the boundary limit %d', (wipLimit) => {
    expect(createColumnRequestSchema.safeParse({ name: 'К', wipLimit }).success).toBe(true);
  });

  it.each([WIP_LIMIT_MIN - 1, WIP_LIMIT_MAX + 1, -1, 1.5, Number.NaN, '3'])(
    'rejects the limit %j',
    (wipLimit) => {
      expect(createColumnRequestSchema.safeParse({ name: 'К', wipLimit }).success).toBe(false);
    },
  );

  it('rejects a missing wipLimit: unlimited must be an explicit null', () => {
    expect(createColumnRequestSchema.safeParse({ name: 'К' }).success).toBe(false);
  });

  it('rejects an afterColumnId that is not a uuid', () => {
    const body = { name: 'К', wipLimit: null, afterColumnId: 'not-a-uuid' };
    expect(createColumnRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects extra fields such as rank', () => {
    const body = { name: 'К', wipLimit: null, rank: 'a0' };
    expect(createColumnRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe('updateColumnRequestSchema', () => {
  it('accepts a rename only', () => {
    expect(updateColumnRequestSchema.safeParse({ name: 'Ревью' }).success).toBe(true);
  });

  it('accepts clearing the limit with null', () => {
    expect(updateColumnRequestSchema.parse({ wipLimit: null })).toEqual({ wipLimit: null });
  });

  it('accepts a position through beforeColumnId', () => {
    const body = { beforeColumnId: neighbourId };
    expect(updateColumnRequestSchema.parse(body)).toEqual(body);
  });

  it('rejects an empty body', () => {
    expect(updateColumnRequestSchema.safeParse({}).success).toBe(false);
  });

  it.each([-1, 0, 1.5, WIP_LIMIT_MAX + 1])('rejects the limit %j', (wipLimit) => {
    expect(updateColumnRequestSchema.safeParse({ wipLimit }).success).toBe(false);
  });

  it('rejects a name over the maximum length', () => {
    const body = { name: 'a'.repeat(COLUMN_NAME_MAX_LENGTH + 1) };
    expect(updateColumnRequestSchema.safeParse(body).success).toBe(false);
  });

  it('rejects an afterColumnId that is not a uuid', () => {
    expect(updateColumnRequestSchema.safeParse({ afterColumnId: '123' }).success).toBe(false);
  });

  it('rejects extra fields', () => {
    expect(updateColumnRequestSchema.safeParse({ name: 'К', boardId: neighbourId }).success).toBe(
      false,
    );
  });
});
