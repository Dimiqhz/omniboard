import { describe, expect, it } from 'vitest';
import { CardMoved } from '../../domain/card/card-moved.event.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { WipLimitExceededError } from '../../domain/errors/wip-limit-exceeded.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { MoveCardCommand } from './move-card.command.js';
import { MoveCardHandler } from './move-card.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '77777777-7777-4777-8777-777777777777';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const TODO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DOING_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DONE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const FOREIGN_COLUMN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CARD_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const TODO_NEXT_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const DOING_FIRST_ID = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';
const DOING_SECOND_ID = 'f4f4f4f4-f4f4-4f4f-8f4f-f4f4f4f4f4f4';
const FOREIGN_CARD_ID = 'f5f5f5f5-f5f5-4f5f-8f5f-f5f5f5f5f5f5';

/** TODO holds two cards, DOING (WIP limit 2) is full, DONE is empty. */
function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: TODO_ID, boardId: BOARD_ID, rank: 'G' });
  seedColumn(kit, { id: DOING_ID, boardId: BOARD_ID, rank: 'V', wipLimit: 2 });
  seedColumn(kit, { id: DONE_ID, boardId: BOARD_ID, rank: 'k' });
  seedColumn(kit, { id: FOREIGN_COLUMN_ID, boardId: OTHER_BOARD_ID, rank: 'G' });
  seedCard(kit, { id: CARD_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });
  seedCard(kit, { id: TODO_NEXT_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'S' });
  seedCard(kit, { id: DOING_FIRST_ID, boardId: BOARD_ID, columnId: DOING_ID, rank: 'G' });
  seedCard(kit, { id: DOING_SECOND_ID, boardId: BOARD_ID, columnId: DOING_ID, rank: 'S' });
  seedCard(kit, {
    id: FOREIGN_CARD_ID,
    boardId: OTHER_BOARD_ID,
    columnId: FOREIGN_COLUMN_ID,
    rank: 'G',
  });
  const handler = new MoveCardHandler(kit.unitOfWork, kit.ids, kit.clock, kit.eventBus);
  return { kit, handler };
}

function move(
  toColumnId: string,
  extra: { afterCardId?: string; beforeCardId?: string; expectedVersion?: number } = {},
  cardId = CARD_ID,
) {
  return new MoveCardCommand(BOARD_ID, cardId, { toColumnId, expectedVersion: 1, ...extra });
}

describe('MoveCardHandler', () => {
  it('records the acting user as the actor of the moved event', async () => {
    const { kit, handler } = setup();

    await handler.execute(
      new MoveCardCommand(BOARD_ID, CARD_ID, { toColumnId: DONE_ID, expectedVersion: 1 }, ACTOR_ID),
    );

    expect(kit.store.cardEvents.map((event) => event.actorId)).toEqual([ACTOR_ID]);
  });

  it('moves the card to another column and bumps the version', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(move(DONE_ID));

    expect(dto).toMatchObject({ id: CARD_ID, columnId: DONE_ID, version: 2 });
    expect(kit.store.cards.get(CARD_ID)?.columnId).toBe(DONE_ID);
  });

  it('puts the card between the named neighbours of the target column', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: DONE_ID, rank: 'G' });
    const last = crypto.randomUUID();
    seedCard(kit, { id: last, boardId: BOARD_ID, columnId: DONE_ID, rank: 'V' });
    const first = [...kit.store.cards.values()].find(
      (card) => card.columnId === DONE_ID && card.rank === 'G',
    );

    const dto = await handler.execute(
      move(DONE_ID, { afterCardId: first?.id, beforeCardId: last }),
    );

    expect(dto.rank > 'G' && dto.rank < 'V').toBe(true);
  });

  it('appends to the end of the target column when no neighbour is named', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: DONE_ID, rank: 'V' });

    const dto = await handler.execute(move(DONE_ID));

    expect(dto.columnId).toBe(DONE_ID);
    expect(dto.rank > 'V').toBe(true);
  });

  it('reorders inside a column to the head with beforeCardId', async () => {
    const { handler } = setup();

    const dto = await handler.execute(move(TODO_ID, { beforeCardId: TODO_NEXT_ID }));

    expect(dto.columnId).toBe(TODO_ID);
    expect(dto.rank < 'S').toBe(true);
  });

  it('moves a card to the end of its own column', async () => {
    const { handler } = setup();

    const dto = await handler.execute(move(TODO_ID, { afterCardId: TODO_NEXT_ID }));

    expect(dto.rank > 'S').toBe(true);
  });

  it('locks both columns in ascending id order and writes a moved event', async () => {
    const { kit, handler } = setup();

    await handler.execute(move(DONE_ID));

    expect(kit.store.lockedColumnIds).toEqual([TODO_ID, DONE_ID]);
    expect(kit.store.cardEvents).toEqual([
      {
        id: SequentialIdGenerator.idAt(1),
        cardId: CARD_ID,
        boardId: BOARD_ID,
        type: 'moved',
        fromColumnId: TODO_ID,
        toColumnId: DONE_ID,
        actorId: null,
        changedFields: [],
        occurredAt: FIXED_CLOCK_START,
      },
    ]);
  });

  it('publishes CardMoved only after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(move(DONE_ID));

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new CardMoved(BOARD_ID, CARD_ID, TODO_ID, DONE_ID)]);
  });

  it('refuses a move into a column that is at its WIP limit', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(move(DOING_ID))).rejects.toThrow(WipLimitExceededError);

    expect(kit.store.cards.get(CARD_ID)).toMatchObject({ columnId: TODO_ID, version: 1 });
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('allows reordering inside a column that is at its WIP limit', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(
      move(DOING_ID, { beforeCardId: DOING_FIRST_ID }, DOING_SECOND_ID),
    );

    expect(dto).toMatchObject({ columnId: DOING_ID, version: 2 });
    expect(dto.rank < 'G').toBe(true);
    expect(kit.eventBus.published).toHaveLength(1);
  });

  it('rejects a stale version without touching the card', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(move(DONE_ID, { expectedVersion: 7 }))).rejects.toThrow(
      VersionConflictError,
    );

    expect(kit.store.cards.get(CARD_ID)).toMatchObject({ columnId: TODO_ID, version: 1 });
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('reports a stale version before an invalid neighbour', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(move(DONE_ID, { expectedVersion: 7, afterCardId: DOING_FIRST_ID })),
    ).rejects.toThrow(VersionConflictError);
  });

  it('rejects a neighbour that sits in another column', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(move(DONE_ID, { afterCardId: DOING_FIRST_ID }))).rejects.toThrow(
      InvalidPositionError,
    );

    expect(kit.store.cards.get(CARD_ID)?.columnId).toBe(TODO_ID);
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([['afterCardId'], ['beforeCardId']])('rejects the card itself as %s', async (field) => {
    const { handler } = setup();

    await expect(handler.execute(move(TODO_ID, { [field]: CARD_ID }))).rejects.toThrow(
      InvalidPositionError,
    );
  });

  it.each([
    ['an unknown card', BOARD_ID, '99999999-9999-4999-8999-999999999999', DONE_ID],
    ['a card of another board', BOARD_ID, FOREIGN_CARD_ID, DONE_ID],
    ['an unknown target column', BOARD_ID, CARD_ID, '99999999-9999-4999-8999-999999999999'],
    ['a target column of another board', BOARD_ID, CARD_ID, FOREIGN_COLUMN_ID],
  ])('reports %s as not found', async (_label, boardId, cardId, toColumnId) => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(new MoveCardCommand(boardId, cardId, { toColumnId, expectedVersion: 1 })),
    ).rejects.toThrow(NotFoundError);

    expect(kit.store.cards.get(CARD_ID)?.columnId).toBe(TODO_ID);
    expect(kit.store.cards.get(FOREIGN_CARD_ID)?.columnId).toBe(FOREIGN_COLUMN_ID);
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });
});
