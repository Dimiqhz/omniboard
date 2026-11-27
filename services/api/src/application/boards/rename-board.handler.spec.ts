import { describe, expect, it } from 'vitest';
import { BoardRenamed } from '../../domain/board/board-renamed.event.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard } from '../testing/seed-kanban.fake.js';
import { RenameBoardCommand } from './rename-board.command.js';
import { RenameBoardHandler } from './rename-board.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const ADVANCE_MS = 60_000;

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID, 'Старое имя');
  const handler = new RenameBoardHandler(kit.unitOfWork, kit.clock, kit.eventBus);
  return { kit, handler };
}

describe('RenameBoardHandler', () => {
  it('stores the new name, bumps updatedAt and returns the DTO', async () => {
    const { kit, handler } = setup();
    kit.clock.advanceMs(ADVANCE_MS);

    const dto = await handler.execute(new RenameBoardCommand(BOARD_ID, ' Новое имя '));

    expect(dto.name).toBe('Новое имя');
    expect(dto.updatedAt).toBe(kit.clock.now().toISOString());
    expect(kit.store.boards.get(BOARD_ID)?.name).toBe('Новое имя');
  });

  it('publishes BoardRenamed after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(new RenameBoardCommand(BOARD_ID, 'Новое имя'));

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new BoardRenamed(BOARD_ID, 'Новое имя')]);
  });

  it('rejects an unknown board and publishes nothing', async () => {
    const { kit, handler } = setup();
    const missing = '44444444-4444-4444-8444-444444444444';

    await expect(handler.execute(new RenameBoardCommand(missing, 'Имя'))).rejects.toThrow(
      NotFoundError,
    );

    expect(kit.eventBus.published).toEqual([]);
  });

  it('rejects an invalid name, keeps the old one and publishes nothing', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(new RenameBoardCommand(BOARD_ID, '   '))).rejects.toThrow(
      InvalidNameError,
    );

    expect(kit.store.boards.get(BOARD_ID)?.name).toBe('Старое имя');
    expect(kit.eventBus.published).toEqual([]);
  });
});
