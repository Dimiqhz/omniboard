import { describe, expect, it } from 'vitest';

import { ROOM_KINDS, roomSchema } from './room.js';

const id = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

describe('roomSchema', () => {
  it.each(ROOM_KINDS)('accepts a %s room', (kind) => {
    expect(roomSchema.parse({ kind, id })).toEqual({ kind, id });
  });

  it('rejects an unknown kind', () => {
    expect(roomSchema.safeParse({ kind: 'lobby', id }).success).toBe(false);
  });

  it('rejects a missing kind', () => {
    expect(roomSchema.safeParse({ id }).success).toBe(false);
  });

  it('rejects a non-uuid id', () => {
    expect(roomSchema.safeParse({ kind: 'board', id: 'board-1' }).success).toBe(false);
  });

  it('rejects an extra field', () => {
    expect(roomSchema.safeParse({ kind: 'board', id, name: 'x' }).success).toBe(false);
  });
});
