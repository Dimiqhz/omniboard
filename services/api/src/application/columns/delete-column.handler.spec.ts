import { describe, expect, it } from 'vitest';
import { ColumnDeleted } from '../../domain/column/column-deleted.event.js';
import { ColumnNotEmptyError } from '../../domain/errors/column-not-empty.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { DeleteColumnCommand } from './delete-column.command.js';
import { DeleteColumnHandler } from './delete-column.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const EMPTY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FULL_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FOREIGN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: EMPTY_ID, boardId: BOARD_ID, rank: 'G' });
  seedColumn(kit, { id: FULL_ID, boardId: BOARD_ID, rank: 'V' });
  seedColumn(kit, { id: FOREIGN_ID, boardId: OTHER_BOARD_ID, rank: 'V' });
  seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: FULL_ID, rank: 'V' });
  const handler = new DeleteColumnHandler(kit.unitOfWork, kit.clock, kit.eventBus);
  return { kit, handler };
}

describe('DeleteColumnHandler', () => {
  it('archives an empty column and hides it from the board', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteColumnCommand(BOARD_ID, EMPTY_ID));

    expect(kit.store.archivedColumnIds.has(EMPTY_ID)).toBe(true);
    const view = await kit.readModel.getBoard(BOARD_ID);
    expect(view?.columns.map((column) => column.id)).toEqual([FULL_ID]);
  });

  it('locks the column and publishes ColumnDeleted after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(new DeleteColumnCommand(BOARD_ID, EMPTY_ID));

    expect(kit.store.lockedColumnIds).toEqual([EMPTY_ID]);
    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new ColumnDeleted(BOARD_ID, EMPTY_ID)]);
  });

  it('refuses a column that still holds cards and publishes nothing', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(new DeleteColumnCommand(BOARD_ID, FULL_ID))).rejects.toThrow(
      ColumnNotEmptyError,
    );

    expect(kit.store.columns.has(FULL_ID)).toBe(true);
    expect(kit.store.archivedColumnIds.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['an unknown board', '99999999-9999-4999-8999-999999999999', EMPTY_ID],
    ['an unknown column', BOARD_ID, '99999999-9999-4999-8999-999999999999'],
    ['a column of another board', BOARD_ID, FOREIGN_ID],
  ])('reports %s as not found', async (_label, boardId, columnId) => {
    const { kit, handler } = setup();

    await expect(handler.execute(new DeleteColumnCommand(boardId, columnId))).rejects.toThrow(
      NotFoundError,
    );

    expect(kit.store.columns.has(FOREIGN_ID)).toBe(true);
    expect(kit.eventBus.published).toEqual([]);
  });
});
