import { boardViewSchema } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { GetBoardHandler } from './get-board.handler.js';
import { GetBoardQuery } from './get-board.query.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const TODO_ID = '55555555-5555-4555-8555-555555555555';
const DOING_ID = '66666666-6666-4666-8666-666666666666';
const FIRST_CARD_ID = '77777777-7777-4777-8777-777777777777';
const SECOND_CARD_ID = '88888888-8888-4888-8888-888888888888';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  return { kit, handler: new GetBoardHandler(kit.readModel) };
}

describe('GetBoardHandler', () => {
  it('returns columns and cards in rank order, and only those of the board', async () => {
    const { kit, handler } = setup();
    seedColumn(kit, { id: DOING_ID, boardId: BOARD_ID, rank: 'k' });
    seedColumn(kit, { id: TODO_ID, boardId: BOARD_ID, rank: 'V' });
    seedColumn(kit, { id: crypto.randomUUID(), boardId: OTHER_BOARD_ID, rank: 'V' });
    seedCard(kit, { id: SECOND_CARD_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'b' });
    seedCard(kit, { id: FIRST_CARD_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'V' });

    const view = await handler.execute(new GetBoardQuery(BOARD_ID));

    expect(boardViewSchema.parse(view)).toEqual(view);
    expect(view.columns.map((column) => column.id)).toEqual([TODO_ID, DOING_ID]);
    expect(view.cards.map((card) => card.id)).toEqual([FIRST_CARD_ID, SECOND_CARD_ID]);
  });

  it('returns an empty board', async () => {
    const { handler } = setup();

    const view = await handler.execute(new GetBoardQuery(BOARD_ID));

    expect(view.columns).toEqual([]);
    expect(view.cards).toEqual([]);
  });

  it('throws NotFoundError for an unknown board', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(new GetBoardQuery('99999999-9999-4999-8999-999999999999')),
    ).rejects.toThrow(NotFoundError);
  });
});
