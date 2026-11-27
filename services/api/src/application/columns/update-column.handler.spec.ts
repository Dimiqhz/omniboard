import { describe, expect, it } from 'vitest';
import { ColumnUpdated } from '../../domain/column/column-updated.event.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { InvalidWipLimitError } from '../../domain/errors/invalid-wip-limit.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { UpdateColumnCommand } from './update-column.command.js';
import { UpdateColumnHandler } from './update-column.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FOREIGN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: A, boardId: BOARD_ID, rank: 'G', name: 'Бэклог', wipLimit: 2 });
  seedColumn(kit, { id: B, boardId: BOARD_ID, rank: 'V', name: 'В работе' });
  seedColumn(kit, { id: C, boardId: BOARD_ID, rank: 'k', name: 'Готово' });
  seedColumn(kit, { id: FOREIGN, boardId: OTHER_BOARD_ID, rank: 'V' });
  const handler = new UpdateColumnHandler(kit.unitOfWork, kit.eventBus);
  const orderedIds = async (): Promise<string[]> =>
    (await kit.readModel.getBoard(BOARD_ID))?.columns.map((column) => column.id) ?? [];
  return { kit, handler, orderedIds };
}

describe('UpdateColumnHandler', () => {
  it('renames a column and publishes ColumnUpdated with the field name', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(new UpdateColumnCommand(BOARD_ID, B, { name: ' Ревью ' }));

    expect(dto.name).toBe('Ревью');
    expect(kit.store.columns.get(B)?.name).toBe('Ревью');
    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new ColumnUpdated(BOARD_ID, B, ['name'])]);
  });

  it('sets and clears the WIP limit', async () => {
    const { kit, handler } = setup();

    await handler.execute(new UpdateColumnCommand(BOARD_ID, B, { wipLimit: 4 }));
    expect(kit.store.columns.get(B)?.wipLimit).toBe(4);

    await handler.execute(new UpdateColumnCommand(BOARD_ID, B, { wipLimit: null }));
    expect(kit.store.columns.get(B)?.wipLimit).toBeNull();
  });

  it('lowers the limit below the number of cards it holds', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: A, rank: 'V' });
    seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: A, rank: 'k' });

    const dto = await handler.execute(new UpdateColumnCommand(BOARD_ID, A, { wipLimit: 1 }));

    expect(dto.wipLimit).toBe(1);
  });

  it('moves a column after a neighbour', async () => {
    const { kit, handler, orderedIds } = setup();

    await handler.execute(new UpdateColumnCommand(BOARD_ID, A, { afterColumnId: C }));

    expect(await orderedIds()).toEqual([B, C, A]);
    expect(kit.eventBus.published).toEqual([new ColumnUpdated(BOARD_ID, A, ['rank'])]);
  });

  it('moves a column before a neighbour', async () => {
    const { handler, orderedIds } = setup();

    await handler.execute(new UpdateColumnCommand(BOARD_ID, C, { beforeColumnId: A }));

    expect(await orderedIds()).toEqual([C, A, B]);
  });

  it('moves a column between two neighbours', async () => {
    const { handler, orderedIds } = setup();

    await handler.execute(
      new UpdateColumnCommand(BOARD_ID, C, { afterColumnId: A, beforeColumnId: B }),
    );

    expect(await orderedIds()).toEqual([A, C, B]);
  });

  it('applies name, limit and position together as one event', async () => {
    const { kit, handler, orderedIds } = setup();

    await handler.execute(
      new UpdateColumnCommand(BOARD_ID, A, { name: 'Ревью', wipLimit: null, afterColumnId: C }),
    );

    expect(await orderedIds()).toEqual([B, C, A]);
    expect(kit.eventBus.published).toEqual([
      new ColumnUpdated(BOARD_ID, A, ['name', 'wipLimit', 'rank']),
    ]);
  });

  it('does nothing and publishes nothing when no field changes', async () => {
    const { kit, handler } = setup();

    await handler.execute(new UpdateColumnCommand(BOARD_ID, B, {}));

    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['the column itself', B],
    ['a column of another board', FOREIGN],
  ])('rejects %s as a neighbour and keeps the order', async (_label, neighbourId) => {
    const { kit, handler, orderedIds } = setup();

    await expect(
      handler.execute(new UpdateColumnCommand(BOARD_ID, B, { afterColumnId: neighbourId })),
    ).rejects.toThrow(InvalidPositionError);

    expect(await orderedIds()).toEqual([A, B, C]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('rejects neighbours given in the wrong order', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(
        new UpdateColumnCommand(BOARD_ID, A, { afterColumnId: C, beforeColumnId: B }),
      ),
    ).rejects.toThrow(InvalidPositionError);
  });

  it.each([
    ['an invalid name', { name: '  ' }, InvalidNameError],
    ['an invalid WIP limit', { wipLimit: 1000 }, InvalidWipLimitError],
  ])('rejects %s and leaves the column unchanged', async (_label, changes, error) => {
    const { kit, handler } = setup();
    const before = kit.store.columns.get(B);

    await expect(handler.execute(new UpdateColumnCommand(BOARD_ID, B, changes))).rejects.toThrow(
      error,
    );

    expect(kit.store.columns.get(B)).toBe(before);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['an unknown board', '99999999-9999-4999-8999-999999999999', B],
    ['an unknown column', BOARD_ID, '99999999-9999-4999-8999-999999999999'],
    ['a column of another board', BOARD_ID, FOREIGN],
  ])('reports %s as not found', async (_label, boardId, columnId) => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(new UpdateColumnCommand(boardId, columnId, { name: 'Имя' })),
    ).rejects.toThrow(NotFoundError);

    expect(kit.eventBus.published).toEqual([]);
  });
});
