import { describe, expect, it } from 'vitest';

import { MAX_SELECTION_NODES } from '../canvas/canvas-limits.js';
import { REALTIME_SCHEMA_VERSION } from './realtime-schema-version.js';
import { CURSOR_TTL_MS, SERVER_EVENT_NAMES, serverEventSchemas } from './server-events.js';

const boardId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const cardId = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';
const columnId = '1f0e7d3a-6b52-4c98-8e14-a5d29b7c3f60';
const userId = '5a7c2e91-3d48-4f06-a1b7-2e9c8d40f163';
const canvasId = '2d7a9e41-8c35-4b60-91f8-6a0d3e5b7c12';
const nodeId = 'e3b0c442-98fc-4c14-9afb-f4c8996fb924';
const opId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const v = REALTIME_SCHEMA_VERSION;
const canvasRoom = { kind: 'canvas', id: canvasId };
const canvasNode = {
  id: nodeId,
  kind: 'service',
  position: { x: 10, y: -20 },
  size: null,
  label: 'API',
  description: '',
  technology: 'NestJS',
  parentId: null,
};
const changeset = {
  canvasId,
  revision: 7,
  opId,
  actorId: userId,
  upsertedNodes: [canvasNode],
  upsertedEdges: [],
  removedNodeIds: [],
  removedEdgeIds: [],
};
const room = { kind: 'board', id: boardId };
const participant = { connectionId: 'AbC123', userId, displayName: 'Анна Соколова' };

const card = {
  id: cardId,
  boardId,
  columnId,
  title: 'Починить деплой',
  description: '',
  number: 1,
  key: 'OMNI-1',
  assigneeId: null,
  labels: [],
  rank: 'm',
  version: 4,
  createdAt: '2026-11-26T10:00:00.000Z',
  updatedAt: '2026-11-27T09:30:00.000Z',
};

const validEvents = {
  'card.moved': { v, boardId, card },
  'card.created': { v, boardId, cardId },
  'card.updated': { v, boardId, cardId },
  'card.deleted': { v, boardId, cardId },
  'column.created': { v, boardId, columnId },
  'column.updated': { v, boardId, columnId },
  'column.deleted': { v, boardId, columnId },
  'board.renamed': { v, boardId },
  'board.deleted': { v, boardId },
  'presence.snapshot': { v, room, participants: [participant] },
  'presence.joined': { v, room, participant },
  'presence.left': { v, room, connectionId: 'AbC123' },
  'session.closed': { v, code: 'forbidden' },
  'cursor.moved': { v, room, connectionId: 'AbC123', x: 1, y: 2, cursorTtlMs: CURSOR_TTL_MS },
  'chat.message': {
    v,
    channelId: boardId,
    message: {
      id: columnId,
      channelId: boardId,
      seq: 12,
      authorId: userId,
      clientMessageId: cardId,
      body: 'Смотрите OMNI-1',
      mentions: [],
      cardIds: [cardId],
      createdAt: '2026-11-27T09:30:00.000Z',
    },
  },
  'chat.activity': { v, channelId: boardId, seq: 12, isMention: true },
  'chat.typing': { v, channelId: boardId, userId, displayName: 'Анна Соколова' },
  'canvas.changed': { v, changeset },
  'canvas.reset': { v, canvasId, revision: 8, document: { nodes: [canvasNode], edges: [] } },
  'selection.changed': { v, room: canvasRoom, connectionId: 'AbC123', nodeIds: [nodeId] },
} as const;

function omitKey(source: object, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source).filter(([name]) => name !== key));
}

describe('serverEventSchemas', () => {
  it('has a valid example for every event', () => {
    expect(Object.keys(validEvents).sort()).toEqual([...SERVER_EVENT_NAMES].sort());
  });

  for (const name of SERVER_EVENT_NAMES) {
    describe(name, () => {
      const schema = serverEventSchemas[name];
      const valid = validEvents[name];

      it('accepts a valid event', () => {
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

  it('accepts an empty presence snapshot', () => {
    const snapshot = { v, room, participants: [] };
    expect(serverEventSchemas['presence.snapshot'].safeParse(snapshot).success).toBe(true);
  });

  it('rejects a presence snapshot with an unknown room kind', () => {
    const snapshot = { v, room: { kind: 'lobby', id: boardId }, participants: [] };
    expect(serverEventSchemas['presence.snapshot'].safeParse(snapshot).success).toBe(false);
  });

  it('rejects a presence participant with an extra field', () => {
    const joined = { v, room, participant: { ...participant, email: 'anna@example.com' } };
    expect(serverEventSchemas['presence.joined'].safeParse(joined).success).toBe(false);
  });

  it('rejects cursor.moved without cursorTtlMs or with a non-positive one', () => {
    const withoutTtl = omitKey(validEvents['cursor.moved'], 'cursorTtlMs');
    expect(serverEventSchemas['cursor.moved'].safeParse(withoutTtl).success).toBe(false);
    expect(
      serverEventSchemas['cursor.moved'].safeParse({
        ...validEvents['cursor.moved'],
        cursorTtlMs: 0,
      }).success,
    ).toBe(false);
  });

  it('accepts session.closed with each closing code and rejects any other', () => {
    const schema = serverEventSchemas['session.closed'];
    expect(schema.safeParse({ v, code: 'unauthorized' }).success).toBe(true);
    expect(schema.safeParse({ v, code: 'forbidden' }).success).toBe(true);
    expect(schema.safeParse({ v, code: 'conflict' }).success).toBe(false);
  });

  it('rejects card.moved with an invalid card', () => {
    expect(
      serverEventSchemas['card.moved'].safeParse({ v, boardId, card: { ...card, version: 0 } })
        .success,
    ).toBe(false);
  });

  it('rejects canvas.changed with revision 0 or an invalid node in the changeset', () => {
    const schema = serverEventSchemas['canvas.changed'];
    expect(schema.safeParse({ v, changeset: { ...changeset, revision: 0 } }).success).toBe(false);
    const badNode = { ...canvasNode, label: 'a\u0000b' };
    expect(
      schema.safeParse({ v, changeset: { ...changeset, upsertedNodes: [badNode] } }).success,
    ).toBe(false);
  });

  it('accepts canvas.reset with an empty document and rejects a negative revision', () => {
    const schema = serverEventSchemas['canvas.reset'];
    expect(
      schema.safeParse({ v, canvasId, revision: 1, document: { nodes: [], edges: [] } }).success,
    ).toBe(true);
    expect(
      schema.safeParse({ v, canvasId, revision: -1, document: { nodes: [], edges: [] } }).success,
    ).toBe(false);
  });

  it('rejects canvas.reset without a document', () => {
    expect(serverEventSchemas['canvas.reset'].safeParse({ v, canvasId, revision: 2 }).success).toBe(
      false,
    );
  });

  it('rejects selection.changed above the selection limit', () => {
    const nodeIds = Array.from({ length: MAX_SELECTION_NODES + 1 }, () => nodeId);
    expect(
      serverEventSchemas['selection.changed'].safeParse({
        v,
        room: canvasRoom,
        connectionId: 'AbC123',
        nodeIds,
      }).success,
    ).toBe(false);
  });
});
