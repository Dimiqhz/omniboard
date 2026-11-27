import { describe, expect, it, vi } from 'vitest';
import { BoardCreated } from '../../domain/board/board-created.event.js';
import { BOARD_NAME_MAX_LENGTH } from '../../domain/board/board.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { TEST_PROJECT_ID, createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { CreateBoardCommand } from './create-board.command.js';
import { CreateBoardHandler } from './create-board.handler.js';

function setup() {
  const kit = createKanbanTestKit();
  const handler = new CreateBoardHandler(kit.unitOfWork, kit.ids, kit.clock, kit.eventBus);
  return { kit, handler };
}

describe('CreateBoardHandler', () => {
  it('stores the board and returns its DTO', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, '  Спринт 12  '));

    const id = SequentialIdGenerator.idAt(1);
    expect(dto).toEqual({
      id,
      projectId: TEST_PROJECT_ID,
      name: 'Спринт 12',
      createdAt: FIXED_CLOCK_START.toISOString(),
      updatedAt: FIXED_CLOCK_START.toISOString(),
    });
    expect(kit.store.boards.get(id)?.name).toBe('Спринт 12');
  });

  it('publishes BoardCreated', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, 'Спринт 12'));

    expect(kit.eventBus.published).toEqual([
      new BoardCreated(dto.id, TEST_PROJECT_ID, 'Спринт 12'),
    ]);
  });

  it('publishes only after the unit of work has committed', async () => {
    const { kit, handler } = setup();
    const committedAtPublish: number[] = [];
    vi.spyOn(kit.eventBus, 'publishAll').mockImplementation(() => {
      committedAtPublish.push(kit.unitOfWork.committedRuns);
    });

    await handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, 'Спринт 12'));

    expect(committedAtPublish).toEqual([1]);
  });

  it('rejects a project that does not exist and publishes nothing', async () => {
    const { kit, handler } = setup();
    const missingProject = '22222222-2222-4222-8222-222222222222';

    await expect(handler.execute(new CreateBoardCommand(missingProject, 'Доска'))).rejects.toThrow(
      NotFoundError,
    );

    expect(kit.store.boards.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   '],
    ['too long', 'я'.repeat(BOARD_NAME_MAX_LENGTH + 1)],
  ])('rejects a %s name, stores nothing and publishes nothing', async (_label, name) => {
    const { kit, handler } = setup();

    await expect(handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, name))).rejects.toThrow(
      InvalidNameError,
    );

    expect(kit.store.boards.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });
});
