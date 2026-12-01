import { describe, expect, it } from 'vitest';
import { CardDeleted } from '../../domain/card/card-deleted.event.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { CreateCardCommand } from './create-card.command.js';
import { CreateCardHandler } from './create-card.handler.js';
import { DeleteCardCommand } from './delete-card.command.js';
import { DeleteCardHandler } from './delete-card.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const COLUMN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_COLUMN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CARD_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const FOREIGN_CARD_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: COLUMN_ID, boardId: BOARD_ID, rank: 'G' });
  seedColumn(kit, { id: OTHER_COLUMN_ID, boardId: OTHER_BOARD_ID, rank: 'G' });
  seedCard(kit, { id: CARD_ID, boardId: BOARD_ID, columnId: COLUMN_ID, rank: 'G' });
  seedCard(kit, {
    id: FOREIGN_CARD_ID,
    boardId: OTHER_BOARD_ID,
    columnId: OTHER_COLUMN_ID,
    rank: 'G',
  });
  const handler = new DeleteCardHandler(kit.unitOfWork, kit.clock, kit.eventBus);
  return { kit, handler };
}

describe('DeleteCardHandler', () => {
  it('archives the card and hides it from the board and from reads', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteCardCommand(BOARD_ID, CARD_ID));

    expect(kit.store.archivedCardIds.has(CARD_ID)).toBe(true);
    const view = await kit.readModel.getBoard(BOARD_ID);
    expect(view?.cards).toEqual([]);
    expect(await kit.readModel.getCard(BOARD_ID, CARD_ID)).toBeNull();
  });

  it('keeps the history of the deleted card', async () => {
    const { kit, handler } = setup();
    const creator = new CreateCardHandler(
      kit.unitOfWork,
      kit.ids,
      kit.clock,
      kit.eventBus,
      kit.assignees,
    );
    const created = await creator.execute(
      new CreateCardCommand(BOARD_ID, {
        columnId: COLUMN_ID,
        title: 'Починить деплой',
        description: '',
      }),
    );

    await handler.execute(new DeleteCardCommand(BOARD_ID, created.id));

    expect(kit.store.cardEvents.map((event) => event.cardId)).toEqual([created.id]);
  });

  it('publishes CardDeleted after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteCardCommand(BOARD_ID, CARD_ID));

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new CardDeleted(BOARD_ID, CARD_ID, COLUMN_ID)]);
  });

  it('frees a place in a column that had a WIP limit', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteCardCommand(BOARD_ID, CARD_ID));

    expect(await kit.unitOfWork.run(({ cards }) => cards.countInColumn(COLUMN_ID))).toBe(0);
  });

  it.each([
    ['an unknown card', BOARD_ID, '99999999-9999-4999-8999-999999999999'],
    ['a card of another board', BOARD_ID, FOREIGN_CARD_ID],
    ['an unknown board', '99999999-9999-4999-8999-999999999999', CARD_ID],
  ])('reports %s as not found', async (_label, boardId, cardId) => {
    const { kit, handler } = setup();

    await expect(handler.execute(new DeleteCardCommand(boardId, cardId))).rejects.toThrow(
      NotFoundError,
    );

    expect(kit.store.archivedCardIds.size).toBe(0);
    expect(kit.store.cards.has(FOREIGN_CARD_ID)).toBe(true);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('refuses to delete the same card twice', async () => {
    const { kit, handler } = setup();
    await handler.execute(new DeleteCardCommand(BOARD_ID, CARD_ID));

    await expect(handler.execute(new DeleteCardCommand(BOARD_ID, CARD_ID))).rejects.toThrow(
      NotFoundError,
    );

    expect(kit.eventBus.published).toHaveLength(1);
  });
});
