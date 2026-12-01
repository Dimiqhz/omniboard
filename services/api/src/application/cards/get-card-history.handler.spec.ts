import { CARD_HISTORY_DEFAULT_LIMIT, CARD_HISTORY_MAX_LIMIT } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import type { BoardReadModel } from '../board-read-model.port.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { CreateCardCommand } from './create-card.command.js';
import { CreateCardHandler } from './create-card.handler.js';
import { GetCardHistoryHandler } from './get-card-history.handler.js';
import { GetCardHistoryQuery } from './get-card-history.query.js';
import { MoveCardCommand } from './move-card.command.js';
import { MoveCardHandler } from './move-card.handler.js';
import { UpdateCardCommand } from './update-card.command.js';
import { UpdateCardHandler } from './update-card.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const TODO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DONE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const OTHER_COLUMN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FOREIGN_CARD_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

async function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: TODO_ID, boardId: BOARD_ID, rank: 'G' });
  seedColumn(kit, { id: DONE_ID, boardId: BOARD_ID, rank: 'V' });
  seedColumn(kit, { id: OTHER_COLUMN_ID, boardId: OTHER_BOARD_ID, rank: 'G' });
  seedCard(kit, {
    id: FOREIGN_CARD_ID,
    boardId: OTHER_BOARD_ID,
    columnId: OTHER_COLUMN_ID,
    rank: 'G',
  });
  const create = new CreateCardHandler(
    kit.unitOfWork,
    kit.ids,
    kit.clock,
    kit.eventBus,
    kit.assignees,
  );
  const update = new UpdateCardHandler(
    kit.unitOfWork,
    kit.ids,
    kit.clock,
    kit.eventBus,
    kit.assignees,
  );
  const move = new MoveCardHandler(kit.unitOfWork, kit.ids, kit.clock, kit.eventBus);

  const card = await create.execute(
    new CreateCardCommand(BOARD_ID, {
      columnId: TODO_ID,
      title: 'Починить деплой',
      description: '',
    }),
  );
  kit.clock.advanceMs(60_000);
  await update.execute(
    new UpdateCardCommand(BOARD_ID, card.id, { title: 'Починить выкладку', expectedVersion: 1 }),
  );
  kit.clock.advanceMs(60_000);
  await move.execute(
    new MoveCardCommand(BOARD_ID, card.id, { toColumnId: DONE_ID, expectedVersion: 2 }),
  );
  return { kit, cardId: card.id, handler: new GetCardHistoryHandler(kit.readModel) };
}

describe('GetCardHistoryHandler', () => {
  it('lists created, updated and moved in the order they happened', async () => {
    const { cardId, handler } = await setup();

    const page = await handler.execute(new GetCardHistoryQuery(BOARD_ID, cardId));

    expect(page.items.map((event) => event.type)).toEqual(['created', 'updated', 'moved']);
    expect(page.items[1]?.changedFields).toEqual(['title']);
    expect(page.items[2]).toMatchObject({ fromColumnId: TODO_ID, toColumnId: DONE_ID });
    expect(page.nextCursor).toBeNull();
  });

  it('pages with the cursor of the previous page', async () => {
    const { cardId, handler } = await setup();

    const first = await handler.execute(new GetCardHistoryQuery(BOARD_ID, cardId, undefined, 2));
    const second = await handler.execute(
      new GetCardHistoryQuery(BOARD_ID, cardId, first.nextCursor ?? undefined, 2),
    );

    expect(first.items.map((event) => event.type)).toEqual(['created', 'updated']);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.map((event) => event.type)).toEqual(['moved']);
    expect(second.nextCursor).toBeNull();
  });

  it('reports a card of another board as not found', async () => {
    const { handler } = await setup();

    await expect(
      handler.execute(new GetCardHistoryQuery(BOARD_ID, FOREIGN_CARD_ID)),
    ).rejects.toThrow(NotFoundError);
  });

  it('reports an unknown card as not found', async () => {
    const { handler } = await setup();

    await expect(
      handler.execute(new GetCardHistoryQuery(BOARD_ID, '99999999-9999-4999-8999-999999999999')),
    ).rejects.toThrow(NotFoundError);
  });

  describe('limit passed to the read model', () => {
    function recordingHandler() {
      const limits: number[] = [];
      const readModel: BoardReadModel = {
        getBoard: () => Promise.resolve(null),
        getCard: () => Promise.resolve(null),
        getCardHistory: (_boardId, _cardId, _cursor, limit) => {
          limits.push(limit);
          return Promise.resolve({ items: [], nextCursor: null });
        },
      };
      return { limits, handler: new GetCardHistoryHandler(readModel) };
    }

    it.each([
      ['a missing limit', undefined, CARD_HISTORY_DEFAULT_LIMIT],
      ['a limit above the maximum', CARD_HISTORY_MAX_LIMIT + 50, CARD_HISTORY_MAX_LIMIT],
      ['the maximum limit', CARD_HISTORY_MAX_LIMIT, CARD_HISTORY_MAX_LIMIT],
      ['zero', 0, CARD_HISTORY_DEFAULT_LIMIT],
      ['a negative limit', -5, CARD_HISTORY_DEFAULT_LIMIT],
      ['a fractional limit', 2.5, CARD_HISTORY_DEFAULT_LIMIT],
      ['NaN', Number.NaN, CARD_HISTORY_DEFAULT_LIMIT],
      ['a valid limit', 7, 7],
    ])('gives the read model a bounded limit for %s', async (_label, limit, expected) => {
      const { limits, handler } = recordingHandler();

      await handler.execute(new GetCardHistoryQuery(BOARD_ID, FOREIGN_CARD_ID, undefined, limit));

      expect(limits).toEqual([expected]);
    });
  });
});
