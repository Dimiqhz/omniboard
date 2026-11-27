import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { GetCardHandler } from './get-card.handler.js';
import { GetCardQuery } from './get-card.query.js';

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
  seedCard(kit, { id: CARD_ID, boardId: BOARD_ID, columnId: COLUMN_ID, rank: 'G', version: 4 });
  seedCard(kit, {
    id: FOREIGN_CARD_ID,
    boardId: OTHER_BOARD_ID,
    columnId: OTHER_COLUMN_ID,
    rank: 'G',
  });
  return { kit, handler: new GetCardHandler(kit.readModel) };
}

describe('GetCardHandler', () => {
  it('returns the card DTO with its version', async () => {
    const { handler } = setup();

    const dto = await handler.execute(new GetCardQuery(BOARD_ID, CARD_ID));

    expect(dto).toMatchObject({ id: CARD_ID, boardId: BOARD_ID, columnId: COLUMN_ID, version: 4 });
  });

  it.each([
    ['an unknown card', BOARD_ID, '99999999-9999-4999-8999-999999999999'],
    ['a card of another board', BOARD_ID, FOREIGN_CARD_ID],
  ])('reports %s as not found', async (_label, boardId, cardId) => {
    const { handler } = setup();

    await expect(handler.execute(new GetCardQuery(boardId, cardId))).rejects.toThrow(NotFoundError);
  });
});
