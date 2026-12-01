import { describe, expect, it } from 'vitest';

import {
  CLIENT_INTENT_NAMES,
  CURSOR_COORDINATE_LIMIT,
  clientIntentSchemas,
} from './client-intents.js';
import { REALTIME_SCHEMA_VERSION } from './realtime-schema-version.js';

const boardId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const cardId = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';
const columnId = '1f0e7d3a-6b52-4c98-8e14-a5d29b7c3f60';
const v = REALTIME_SCHEMA_VERSION;
const room = { kind: 'board', id: boardId };

const validIntents = {
  'room.join': { v, room },
  'room.leave': { v, room },
  'card.move': { v, boardId, cardId, toColumnId: columnId, expectedVersion: 3 },
  'cursor.move': { v, room, x: 10.5, y: -20 },
  'chat.send': {
    v,
    channelId: boardId,
    clientMessageId: cardId,
    body: 'Выкатываем в пятницу',
    mentions: [columnId],
    cardIds: [cardId],
  },
  'chat.typing': { v, channelId: boardId },
} as const;

function omitKey(source: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source).filter(([name]) => name !== key));
}

describe('clientIntentSchemas', () => {
  it('has a valid example for every intent', () => {
    expect(Object.keys(validIntents).sort()).toEqual([...CLIENT_INTENT_NAMES].sort());
  });

  for (const name of CLIENT_INTENT_NAMES) {
    describe(name, () => {
      const schema = clientIntentSchemas[name];
      const valid = validIntents[name];

      it('accepts a valid intent', () => {
        expect(schema.parse(valid)).toEqual(valid);
      });

      it('rejects a wrong schema version', () => {
        expect(schema.safeParse({ ...valid, v: REALTIME_SCHEMA_VERSION + 1 }).success).toBe(false);
      });

      it('rejects a missing schema version', () => {
        expect(schema.safeParse(omitKey(valid, 'v')).success).toBe(false);
      });

      it('rejects an extra field', () => {
        expect(schema.safeParse({ ...valid, extra: true }).success).toBe(false);
      });
    });
  }

  it('rejects an unknown room kind in room.join', () => {
    const parsed = clientIntentSchemas['room.join'].safeParse({
      v,
      room: { kind: 'lobby', id: boardId },
    });
    expect(parsed.success).toBe(false);
  });

  it('accepts canvas and chat rooms in room.join (access is decided by the gateway)', () => {
    for (const kind of ['canvas', 'chat']) {
      expect(
        clientIntentSchemas['room.join'].safeParse({ v, room: { kind, id: boardId } }).success,
      ).toBe(true);
    }
  });

  it('accepts neighbour ids in card.move', () => {
    const intent = { ...validIntents['card.move'], afterCardId: cardId, beforeCardId: cardId };
    expect(clientIntentSchemas['card.move'].safeParse(intent).success).toBe(true);
  });

  it('rejects card.move without expectedVersion or with a non-uuid target column', () => {
    const withoutVersion = omitKey(validIntents['card.move'], 'expectedVersion');
    expect(clientIntentSchemas['card.move'].safeParse(withoutVersion).success).toBe(false);
    expect(
      clientIntentSchemas['card.move'].safeParse({ ...validIntents['card.move'], toColumnId: '1' })
        .success,
    ).toBe(false);
  });

  it('accepts cursor coordinates exactly at the limit', () => {
    const intent = { v, room, x: CURSOR_COORDINATE_LIMIT, y: -CURSOR_COORDINATE_LIMIT };
    expect(clientIntentSchemas['cursor.move'].safeParse(intent).success).toBe(true);
  });

  it.each([
    ['above the limit', CURSOR_COORDINATE_LIMIT + 1],
    ['below the limit', -CURSOR_COORDINATE_LIMIT - 1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['a string', '5'],
  ])('rejects a cursor x %s', (_label, x) => {
    expect(clientIntentSchemas['cursor.move'].safeParse({ v, room, x, y: 0 }).success).toBe(false);
  });

  describe('chat.send', () => {
    const valid = validIntents['chat.send'];
    const schema = clientIntentSchemas['chat.send'];

    it('fills empty mention and card lists when they are omitted', () => {
      const bare = omitKey(omitKey(valid, 'mentions'), 'cardIds');
      expect(schema.parse(bare)).toEqual({ ...bare, mentions: [], cardIds: [] });
    });

    it('rejects a missing clientMessageId or channelId', () => {
      expect(schema.safeParse(omitKey(valid, 'clientMessageId')).success).toBe(false);
      expect(schema.safeParse(omitKey(valid, 'channelId')).success).toBe(false);
    });

    it('rejects a body with U+0000, a blank body and a body over the limit', () => {
      expect(schema.safeParse({ ...valid, body: 'a\u0000b' }).success).toBe(false);
      expect(schema.safeParse({ ...valid, body: '  \n ' }).success).toBe(false);
      expect(schema.safeParse({ ...valid, body: 'x'.repeat(4001) }).success).toBe(false);
      expect(schema.safeParse({ ...valid, body: 'x'.repeat(4000) }).success).toBe(true);
    });
  });
});
