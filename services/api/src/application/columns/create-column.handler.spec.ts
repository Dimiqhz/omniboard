import { describe, expect, it } from 'vitest';
import { ColumnCreated } from '../../domain/column/column-created.event.js';
import { COLUMN_NAME_MAX_LENGTH, MAX_COLUMNS_PER_BOARD } from '../../domain/column/column.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { InvalidWipLimitError } from '../../domain/errors/invalid-wip-limit.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { rankBetween } from '../../domain/rank/fractional-rank.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedColumn } from '../testing/seed-kanban.fake.js';
import { CreateColumnCommand } from './create-column.command.js';
import { CreateColumnHandler } from './create-column.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  const handler = new CreateColumnHandler(kit.unitOfWork, kit.ids, kit.eventBus);
  const orderedIds = async (): Promise<string[]> =>
    (await kit.readModel.getBoard(BOARD_ID))?.columns.map((column) => column.id) ?? [];
  return { kit, handler, orderedIds };
}

describe('CreateColumnHandler', () => {
  it('creates a column and returns its DTO', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(new CreateColumnCommand(BOARD_ID, ' В работе ', 3));

    expect(dto).toMatchObject({ boardId: BOARD_ID, name: 'В работе', wipLimit: 3 });
    expect(kit.store.columns.get(dto.id)?.rank).toBe(dto.rank);
  });

  it('appends columns at the end when no neighbour is given', async () => {
    const { handler, orderedIds } = setup();

    const first = await handler.execute(new CreateColumnCommand(BOARD_ID, 'Бэклог', null));
    const second = await handler.execute(new CreateColumnCommand(BOARD_ID, 'В работе', null));
    const third = await handler.execute(new CreateColumnCommand(BOARD_ID, 'Готово', null));

    expect(await orderedIds()).toEqual([first.id, second.id, third.id]);
  });

  it('inserts a column right after the named neighbour', async () => {
    const { handler, orderedIds } = setup();
    const first = await handler.execute(new CreateColumnCommand(BOARD_ID, 'Бэклог', null));
    const last = await handler.execute(new CreateColumnCommand(BOARD_ID, 'Готово', null));

    const middle = await handler.execute(
      new CreateColumnCommand(BOARD_ID, 'В работе', null, first.id),
    );

    expect(await orderedIds()).toEqual([first.id, middle.id, last.id]);
  });

  it('publishes ColumnCreated after the commit', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(new CreateColumnCommand(BOARD_ID, 'Бэклог', null));

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.store.lockedBoardIds).toEqual([BOARD_ID]);
    expect(kit.eventBus.published).toEqual([new ColumnCreated(BOARD_ID, dto.id)]);
  });

  it('rejects an unknown board', async () => {
    const { kit, handler } = setup();
    const missing = '99999999-9999-4999-8999-999999999999';

    await expect(handler.execute(new CreateColumnCommand(missing, 'К', null))).rejects.toThrow(
      NotFoundError,
    );

    expect(kit.eventBus.published).toEqual([]);
  });

  it('rejects a neighbour that belongs to another board', async () => {
    const { kit, handler } = setup();
    const foreign = seedColumn(kit, {
      id: crypto.randomUUID(),
      boardId: OTHER_BOARD_ID,
      rank: 'V',
    });

    await expect(
      handler.execute(new CreateColumnCommand(BOARD_ID, 'К', null, foreign.id)),
    ).rejects.toThrow(InvalidPositionError);

    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['an empty name', '', null, InvalidNameError],
    ['a too long name', 'я'.repeat(COLUMN_NAME_MAX_LENGTH + 1), null, InvalidNameError],
    ['a zero WIP limit', 'К', 0, InvalidWipLimitError],
    ['a fractional WIP limit', 'К', 1.5, InvalidWipLimitError],
  ])('rejects %s, stores nothing and publishes nothing', async (_label, name, wipLimit, error) => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(new CreateColumnCommand(BOARD_ID, name, wipLimit)),
    ).rejects.toThrow(error);

    expect(kit.store.columns.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('accepts the last column the board may hold and refuses the next one', async () => {
    const { kit, handler } = setup();
    let rank: string | null = null;
    for (let index = 0; index < MAX_COLUMNS_PER_BOARD - 1; index += 1) {
      rank = rankBetween(rank, null);
      seedColumn(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, rank });
    }

    await handler.execute(new CreateColumnCommand(BOARD_ID, 'Пятидесятая', null));
    kit.eventBus.published.length = 0;

    await expect(
      handler.execute(new CreateColumnCommand(BOARD_ID, 'Лишняя', null)),
    ).rejects.toThrow(LimitExceededError);
    expect(kit.store.columns.size).toBe(MAX_COLUMNS_PER_BOARD);
    expect(kit.eventBus.published).toEqual([]);
  });
});
