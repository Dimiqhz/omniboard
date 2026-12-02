import type { QueryBus } from '@nestjs/cqrs';
import { type Card, REALTIME_SCHEMA_VERSION, serverEventSchemas } from '@omniboard/contracts';
import { Logger } from '@nestjs/common';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { BoardDeleted } from '../../domain/board/board-deleted.event.js';
import { BoardRenamed } from '../../domain/board/board-renamed.event.js';
import { CanvasChangedEvent } from '../../domain/canvas/canvas-changed.event.js';
import type { CanvasChangeset } from '../../domain/canvas/canvas-changeset.js';
import type { CanvasNode } from '../../domain/canvas/canvas-node.js';
import { CanvasResetEvent } from '../../domain/canvas/canvas-reset.event.js';
import { CardCreated } from '../../domain/card/card-created.event.js';
import { CardDeleted } from '../../domain/card/card-deleted.event.js';
import { CardMoved } from '../../domain/card/card-moved.event.js';
import { CardUpdated } from '../../domain/card/card-updated.event.js';
import { ColumnCreated } from '../../domain/column/column-created.event.js';
import { ColumnDeleted } from '../../domain/column/column-deleted.event.js';
import { ColumnUpdated } from '../../domain/column/column-updated.event.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { RealtimeEventBroadcaster } from './realtime-event-broadcaster.js';

const v = REALTIME_SCHEMA_VERSION;
const boardId = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const cardId = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';
const columnId = '1f0e7d3a-6b52-4c98-8e14-a5d29b7c3f60';
const otherColumnId = '2a3b4c5d-6e7f-4a81-9b92-a3b4c5d6e7f8';

const canvasId = '3c5e7a91-2b4d-4f68-8a0c-1d3f5b7e9a24';
const nodeId = '7e1d3b5f-9a2c-4e46-b8d0-2f4a6c8e0b13';
const node: CanvasNode = {
  id: nodeId,
  kind: 'service',
  position: { x: 10, y: 20 },
  size: null,
  label: 'API',
  description: '',
  technology: 'NestJS',
  parentId: null,
};
const changeset: CanvasChangeset = {
  canvasId,
  revision: 7,
  opId: '8f2e4c6a-0b1d-4a35-9c57-3e5a7c9b1d02',
  actorId: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  upsertedNodes: [node],
  upsertedEdges: [],
  removedNodeIds: [],
  removedEdgeIds: [],
};

const card: Card = {
  id: cardId,
  boardId,
  columnId: otherColumnId,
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

function setUp(read: () => Promise<Card> = () => Promise.resolve(card)) {
  const emit = vi.fn<(event: string, ...args: unknown[]) => boolean>(() => true);
  const to = vi.fn<(room: string) => { emit: typeof emit }>(() => ({ emit }));
  const execute = vi.fn(read);
  const queries: Pick<QueryBus, 'execute'> = { execute };
  const broadcaster = new RealtimeEventBroadcaster({ server: { to } }, queries);
  return { broadcaster, to, emit, execute };
}

describe('RealtimeEventBroadcaster', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it.each([
    ['card.created', new CardCreated(boardId, cardId, columnId), { v, boardId, cardId }],
    ['card.updated', new CardUpdated(boardId, cardId, ['title']), { v, boardId, cardId }],
    ['card.deleted', new CardDeleted(boardId, cardId, columnId), { v, boardId, cardId }],
    ['column.created', new ColumnCreated(boardId, columnId), { v, boardId, columnId }],
    ['column.updated', new ColumnUpdated(boardId, columnId, ['name']), { v, boardId, columnId }],
    ['column.deleted', new ColumnDeleted(boardId, columnId), { v, boardId, columnId }],
    ['board.renamed', new BoardRenamed(boardId, 'Новое имя'), { v, boardId }],
    ['board.deleted', new BoardDeleted(boardId), { v, boardId }],
  ] as const)(
    'sends %s to the room of the board as a signal with identifiers',
    async (name, event, payload) => {
      const { broadcaster, to, emit, execute } = setUp();

      await broadcaster.handle(event);

      expect(to).toHaveBeenCalledExactlyOnceWith(`board:${boardId}`);
      expect(emit).toHaveBeenCalledExactlyOnceWith(name, payload);
      expect(serverEventSchemas[name].safeParse(payload).success).toBe(true);
      expect(execute).not.toHaveBeenCalled();
    },
  );

  it('adds the card with its current position to card.moved', async () => {
    const { broadcaster, emit, execute } = setUp();

    await broadcaster.handle(new CardMoved(boardId, cardId, columnId, otherColumnId));

    expect(execute).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledExactlyOnceWith('card.moved', { v, boardId, card });
  });

  it('sends nothing when the card is gone by the time of the broadcast', async () => {
    const { broadcaster, emit } = setUp(() =>
      Promise.reject(new NotFoundError('Card does not exist.')),
    );

    await broadcaster.handle(new CardMoved(boardId, cardId, columnId, otherColumnId));

    expect(emit).not.toHaveBeenCalled();
  });

  it('does not throw when the read fails: the command has already succeeded', async () => {
    const { broadcaster, emit } = setUp(() => Promise.reject(new Error('connection lost')));

    await expect(
      broadcaster.handle(new CardMoved(boardId, cardId, columnId, otherColumnId)),
    ).resolves.toBeUndefined();
    expect(emit).not.toHaveBeenCalled();
  });

  it('sends canvas.changed with the changeset to the room of the canvas', async () => {
    const { broadcaster, to, emit, execute } = setUp();

    await broadcaster.handle(new CanvasChangedEvent(changeset));

    const payload = { v, changeset };
    expect(to).toHaveBeenCalledExactlyOnceWith(`canvas:${canvasId}`);
    expect(emit).toHaveBeenCalledExactlyOnceWith('canvas.changed', payload);
    expect(serverEventSchemas['canvas.changed'].safeParse(payload).success).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it('sends canvas.reset with the whole document to the room of the canvas', async () => {
    const { broadcaster, to, emit } = setUp();

    await broadcaster.handle(new CanvasResetEvent(canvasId, 9, [node], []));

    const payload = { v, canvasId, revision: 9, document: { nodes: [node], edges: [] } };
    expect(to).toHaveBeenCalledExactlyOnceWith(`canvas:${canvasId}`);
    expect(emit).toHaveBeenCalledExactlyOnceWith('canvas.reset', payload);
    expect(serverEventSchemas['canvas.reset'].safeParse(payload).success).toBe(true);
  });
});
