import { describe, expect, it, vi } from 'vitest';
import { BoardCreated } from '../../domain/board/board-created.event.js';
import { BOARD_NAME_MAX_LENGTH } from '../../domain/board/board.js';
import { PlanLimitExceededError } from '../../domain/errors/plan-limit-exceeded.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import {
  TEST_BOARDS_ORGANIZATION_ID,
  TEST_PROJECT_ID,
  createKanbanTestKit,
} from '../testing/kanban-test-kit.fake.js';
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

  describe('plan limit', () => {
    const OTHER_PROJECT_ID = '44444444-4444-4444-8444-444444444444';
    const OTHER_ORGANIZATION_ID = '55555555-5555-4555-8555-555555555555';
    const PLAN_START = new Date('2026-11-01T00:00:00.000Z');

    function setupFreePlan() {
      const context = setup();
      context.kit.store.organizationPlans.set(TEST_BOARDS_ORGANIZATION_ID, {
        plan: 'free',
        seatCount: 5,
        billingPeriodStart: PLAN_START,
      });
      return context;
    }

    async function createBoards(handler: CreateBoardHandler, count: number): Promise<void> {
      for (let index = 0; index < count; index += 1) {
        await handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, `Доска ${String(index)}`));
      }
    }

    it('lets the board at the limit of the plan through', async () => {
      const { kit, handler } = setupFreePlan();

      await createBoards(handler, 3);

      expect(kit.store.boards.size).toBe(3);
    });

    it('refuses the board beyond the limit, stores nothing and publishes nothing', async () => {
      const { kit, handler } = setupFreePlan();
      await createBoards(handler, 3);
      kit.eventBus.published.length = 0;

      const refused = handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, 'Четвёртая'));

      await expect(refused).rejects.toThrow(PlanLimitExceededError);
      await expect(refused).rejects.toMatchObject({ resource: 'boards', limit: 3, plan: 'free' });
      expect(kit.store.boards.size).toBe(3);
      expect(kit.eventBus.published).toEqual([]);
    });

    it('does not count an archived board', async () => {
      const { kit, handler } = setupFreePlan();
      await createBoards(handler, 3);
      const [archivedId] = [...kit.store.boards.keys()];
      kit.store.boards.delete(archivedId ?? '');

      await expect(
        handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, 'Вместо архивной')),
      ).resolves.toBeDefined();
    });

    it('does not count the boards of another organization', async () => {
      const { kit, handler } = setupFreePlan();
      kit.store.organizationOfProject.set(OTHER_PROJECT_ID, OTHER_ORGANIZATION_ID);
      kit.store.organizationPlans.set(OTHER_ORGANIZATION_ID, {
        plan: 'free',
        seatCount: 5,
        billingPeriodStart: PLAN_START,
      });
      for (let index = 0; index < 3; index += 1) {
        await handler.execute(new CreateBoardCommand(OTHER_PROJECT_ID, `Чужая ${String(index)}`));
      }

      await expect(
        handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, 'Своя первая')),
      ).resolves.toBeDefined();
    });

    it('never limits boards on a plan without a board limit', async () => {
      const { kit, handler } = setup();

      await createBoards(handler, 25);

      expect(kit.store.boards.size).toBe(25);
    });

    it('locks the organization before it counts or inserts anything', async () => {
      const { kit, handler } = setupFreePlan();

      await handler.execute(new CreateBoardCommand(TEST_PROJECT_ID, 'Первая'));

      expect(kit.store.lockLog).toEqual([`organization:${TEST_BOARDS_ORGANIZATION_ID}`]);
    });

    it('answers NotFound, not a plan error, for a project that does not exist', async () => {
      const { handler } = setupFreePlan();

      await expect(
        handler.execute(new CreateBoardCommand('66666666-6666-4666-8666-666666666666', 'Доска')),
      ).rejects.toThrow(NotFoundError);
    });
  });
});
