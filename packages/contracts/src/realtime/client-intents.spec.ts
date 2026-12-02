import { describe, expect, it } from 'vitest';

import {
  CLIENT_INTENT_NAMES,
  CURSOR_COORDINATE_LIMIT,
  clientIntentSchemas,
} from './client-intents.js';
import { MAX_SELECTION_NODES } from '../canvas/canvas-limits.js';
import { REALTIME_SCHEMA_VERSION } from './realtime-schema-version.js';

const boardId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const cardId = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';
const columnId = '1f0e7d3a-6b52-4c98-8e14-a5d29b7c3f60';
const canvasId = '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12';
const nodeId = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
const opId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const v = REALTIME_SCHEMA_VERSION;
const room = { kind: 'board', id: boardId };
const canvasRoom = { kind: 'canvas', id: canvasId };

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
  'canvas.operation': {
    v,
    canvasId,
    operation: { type: 'node.delete', opId, nodeId },
  },
  'selection.change': { v, room: canvasRoom, nodeIds: [nodeId] },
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

  it('rejects canvas.operation with an invalid operation', () => {
    const intent = { v, canvasId, operation: { type: 'node.delete', opId, nodeId: 'x' } };
    expect(clientIntentSchemas['canvas.operation'].safeParse(intent).success).toBe(false);
  });

  it('rejects canvas.operation with an unknown operation type', () => {
    const intent = { v, canvasId, operation: { type: 'canvas.drop', opId } };
    expect(clientIntentSchemas['canvas.operation'].safeParse(intent).success).toBe(false);
  });

  it('rejects canvas.operation with a non-uuid canvasId', () => {
    const intent = { ...validIntents['canvas.operation'], canvasId: '1' };
    expect(clientIntentSchemas['canvas.operation'].safeParse(intent).success).toBe(false);
  });

  it('accepts selection.change with an empty selection and exactly the limit', () => {
    const schema = clientIntentSchemas['selection.change'];
    expect(schema.safeParse({ v, room: canvasRoom, nodeIds: [] }).success).toBe(true);
    const atLimit = Array.from({ length: MAX_SELECTION_NODES }, () => nodeId);
    expect(schema.safeParse({ v, room: canvasRoom, nodeIds: atLimit }).success).toBe(true);
  });

  it('rejects selection.change above the limit', () => {
    const tooMany = Array.from({ length: MAX_SELECTION_NODES + 1 }, () => nodeId);
    expect(
      clientIntentSchemas['selection.change'].safeParse({ v, room: canvasRoom, nodeIds: tooMany })
        .success,
    ).toBe(false);
  });

  it('rejects selection.change with a non-uuid node id', () => {
    expect(
      clientIntentSchemas['selection.change'].safeParse({ v, room: canvasRoom, nodeIds: ['a'] })
        .success,
    ).toBe(false);
  });
});
