import { describe, expect, it } from 'vitest';
import { BoardDeleted } from '../../domain/board/board-deleted.event.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { DeleteBoardCommand } from './delete-board.command.js';
import { DeleteBoardHandler } from './delete-board.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const COLUMN_ID = '55555555-5555-4555-8555-555555555555';
const CARD_ID = '66666666-6666-4666-8666-666666666666';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedColumn(kit, { id: COLUMN_ID, boardId: BOARD_ID, rank: 'V' });
  seedCard(kit, { id: CARD_ID, boardId: BOARD_ID, columnId: COLUMN_ID, rank: 'V' });
  const handler = new DeleteBoardHandler(kit.unitOfWork, kit.clock, kit.eventBus);
  return { kit, handler };
}

describe('DeleteBoardHandler', () => {
  it('archives the board with its columns and cards instead of removing them', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteBoardCommand(BOARD_ID));

    expect(kit.store.boards.has(BOARD_ID)).toBe(false);
    expect(kit.store.archivedBoardIds.has(BOARD_ID)).toBe(true);
    expect(kit.store.archivedColumnIds.has(COLUMN_ID)).toBe(true);
    expect(kit.store.archivedCardIds.has(CARD_ID)).toBe(true);
  });

  it('locks the board row and publishes BoardDeleted after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteBoardCommand(BOARD_ID));

    expect(kit.store.lockedBoardIds).toEqual([BOARD_ID]);
    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new BoardDeleted(BOARD_ID)]);
  });

  it('hides the archived board from the read model', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteBoardCommand(BOARD_ID));

    expect(await kit.readModel.getBoard(BOARD_ID)).toBeNull();
  });

  it('reports an unknown board and a repeated delete as not found, publishing nothing', async () => {
    const { kit, handler } = setup();
    const missing = '44444444-4444-4444-8444-444444444444';

    await expect(handler.execute(new DeleteBoardCommand(missing))).rejects.toThrow(NotFoundError);
    await handler.execute(new DeleteBoardCommand(BOARD_ID));
    kit.eventBus.published.length = 0;
    await expect(handler.execute(new DeleteBoardCommand(BOARD_ID))).rejects.toThrow(NotFoundError);

    expect(kit.eventBus.published).toEqual([]);
  });
});
