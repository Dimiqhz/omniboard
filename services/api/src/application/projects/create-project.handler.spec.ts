import { describe, expect, it } from 'vitest';
import { BoardCreated } from '../../domain/board/board-created.event.js';
import { ColumnCreated } from '../../domain/column/column-created.event.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidProjectKeyError } from '../../domain/errors/invalid-project-key.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { OrganizationRequiredError } from '../../domain/errors/organization-required.error.js';
import { PlanLimitExceededError } from '../../domain/errors/plan-limit-exceeded.error.js';
import { ProjectKeyTakenError } from '../../domain/errors/project-key-taken.error.js';
import { AuthorizeAction } from '../authorization/authorize-action.js';
import { InMemoryResourceScopeResolver } from '../testing/in-memory-resource-scope-resolver.fake.js';
import { InMemoryUserAccountRepository } from '../testing/in-memory-user-account-repository.fake.js';
import {
  TEST_BOARDS_ORGANIZATION_ID,
  createKanbanTestKit,
} from '../testing/kanban-test-kit.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { CreateProjectCommand } from './create-project.command.js';
import { CreateProjectHandler } from './create-project.handler.js';

const ORGANIZATION = TEST_BOARDS_ORGANIZATION_ID;
const OTHER_ORGANIZATION = '44444444-4444-4444-8444-444444444444';
const OWNER = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const ADMIN = '7a0d3c55-2b91-4e68-8d14-6c5f9e2a1b30';
const MEMBER = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';
const VIEWER = '2d8b6f14-3c70-4a95-9e21-8b4d1c6a7f02';
const OUTSIDER = '6c3a9d82-5e17-4b40-a0f6-1d9e7b2c4a58';

function setup() {
  const kit = createKanbanTestKit();
  const resolver = new InMemoryResourceScopeResolver();
  const accounts = new InMemoryUserAccountRepository();
  const join = (
    userId: string,
    organizationId: string,
    role: 'owner' | 'admin' | 'member' | 'viewer',
  ) => {
    resolver.addMembership(organizationId, userId, role);
    accounts.memberships.push({ organizationId, userId, role });
  };
  join(OWNER, ORGANIZATION, 'owner');
  join(ADMIN, ORGANIZATION, 'admin');
  join(MEMBER, ORGANIZATION, 'member');
  join(VIEWER, ORGANIZATION, 'viewer');
  const handler = new CreateProjectHandler(
    kit.unitOfWork,
    accounts,
    new AuthorizeAction(resolver),
    kit.ids,
    kit.clock,
    kit.eventBus,
  );
  return { kit, handler, join, accounts };
}

describe('CreateProjectHandler', () => {
  it('creates the project with the first board "Основная" and its four columns in order', async () => {
    const { kit, handler } = setup();

    const summary = await handler.execute(
      new CreateProjectCommand(OWNER, ORGANIZATION, '  Платформа  ', 'PLAT'),
    );

    expect(summary).toEqual({
      id: SequentialIdGenerator.idAt(1),
      organizationId: ORGANIZATION,
      key: 'PLAT',
      name: 'Платформа',
      boards: [{ id: SequentialIdGenerator.idAt(2), name: 'Основная' }],
    });
    const columns = [...kit.store.columns.values()].sort((first, second) =>
      first.rank < second.rank ? -1 : 1,
    );
    expect(columns.map((column) => column.name)).toEqual(['Бэклог', 'В работе', 'Ревью', 'Готово']);
    expect(columns.every((column) => column.boardId === SequentialIdGenerator.idAt(2))).toBe(true);
    expect(kit.store.organizationOfProject.get(summary.id)).toBe(ORGANIZATION);
  });

  it('lets an admin create it too', async () => {
    const { handler } = setup();

    const summary = await handler.execute(
      new CreateProjectCommand(ADMIN, ORGANIZATION, 'Платформа', 'PLAT'),
    );

    expect(summary.key).toBe('PLAT');
  });

  it.each([
    ['a member', MEMBER],
    ['a viewer', VIEWER],
    ['a stranger', OUTSIDER],
  ])('refuses %s with Forbidden and stores nothing', async (_who, principal) => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(new CreateProjectCommand(principal, ORGANIZATION, 'Платформа', 'PLAT')),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(kit.store.projects.size).toBe(0);
    expect(kit.store.boards.size).toBe(0);
  });

  it('does not let an owner of another organization create a project in this one', async () => {
    const { kit, handler, join } = setup();
    join(OUTSIDER, OTHER_ORGANIZATION, 'owner');

    await expect(
      handler.execute(new CreateProjectCommand(OUTSIDER, ORGANIZATION, 'Платформа', 'PLAT')),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(kit.store.projects.size).toBe(0);
  });

  it('answers ProjectKeyTaken for a key the organization already uses and rolls nothing forward', async () => {
    const { kit, handler } = setup();
    await handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, 'Платформа', 'PLAT'));

    await expect(
      handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, 'Другое', 'PLAT')),
    ).rejects.toBeInstanceOf(ProjectKeyTakenError);

    expect(kit.store.projects.size).toBe(1);
    expect(kit.store.boards.size).toBe(1);
  });

  it('refuses a key that is not 2 to 10 capital letters and a blank name', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, 'Платформа', 'p')),
    ).rejects.toBeInstanceOf(InvalidProjectKeyError);
    await expect(
      handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, '   ', 'PLAT')),
    ).rejects.toMatchObject({ code: 'INVALID_NAME' });
  });

  it('answers PLAN_LIMIT_EXCEEDED when the first board would pass the board limit of the plan', async () => {
    const { kit, handler } = setup();
    kit.store.organizationPlans.set(ORGANIZATION, {
      plan: 'free',
      seatCount: 5,
      billingPeriodStart: new Date('2026-11-01T00:00:00.000Z'),
    });
    for (const key of ['ONE', 'TWO', 'THREE']) {
      await handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, key, key));
    }

    await expect(
      handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, 'Четвёртый', 'FOUR')),
    ).rejects.toBeInstanceOf(PlanLimitExceededError);

    expect(kit.store.projects.size).toBe(3);
  });

  it('takes the only organization of the caller when none is named', async () => {
    const { handler } = setup();

    const summary = await handler.execute(
      new CreateProjectCommand(OWNER, undefined, 'Платформа', 'PLAT'),
    );

    expect(summary.organizationId).toBe(ORGANIZATION);
  });

  it('asks for the organization when the caller belongs to several', async () => {
    const { kit, handler, join } = setup();
    join(OWNER, OTHER_ORGANIZATION, 'owner');

    await expect(
      handler.execute(new CreateProjectCommand(OWNER, undefined, 'Платформа', 'PLAT')),
    ).rejects.toBeInstanceOf(OrganizationRequiredError);

    expect(kit.store.projects.size).toBe(0);
  });

  it('answers Forbidden to a caller without any organization when none is named', async () => {
    const { handler } = setup();

    await expect(
      handler.execute(new CreateProjectCommand(OUTSIDER, undefined, 'Платформа', 'PLAT')),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('answers NotFound when the authorised organization has no plan row', async () => {
    const { kit, handler, join } = setup();
    join(OWNER, OTHER_ORGANIZATION, 'owner');

    await expect(
      handler.execute(new CreateProjectCommand(OWNER, OTHER_ORGANIZATION, 'Платформа', 'PLAT')),
    ).rejects.toBeInstanceOf(NotFoundError);

    expect(kit.store.projects.size).toBe(0);
  });

  it('publishes BoardCreated and four ColumnCreated after the commit', async () => {
    const { kit, handler } = setup();

    const summary = await handler.execute(
      new CreateProjectCommand(OWNER, ORGANIZATION, 'Платформа', 'PLAT'),
    );

    const boardId = SequentialIdGenerator.idAt(2);
    expect(kit.eventBus.published).toEqual([
      new BoardCreated(boardId, summary.id, 'Основная'),
      ...[3, 4, 5, 6].map(
        (position) => new ColumnCreated(boardId, SequentialIdGenerator.idAt(position)),
      ),
    ]);
  });

  it('publishes nothing when the transaction fails', async () => {
    const { kit, handler } = setup();
    await handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, 'Платформа', 'PLAT'));
    kit.eventBus.published.length = 0;

    await expect(
      handler.execute(new CreateProjectCommand(OWNER, ORGANIZATION, 'Дубль', 'PLAT')),
    ).rejects.toBeInstanceOf(ProjectKeyTakenError);

    expect(kit.eventBus.published).toEqual([]);
  });
});
