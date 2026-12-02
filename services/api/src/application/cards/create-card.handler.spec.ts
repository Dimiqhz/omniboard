import { describe, expect, it } from 'vitest';
import { CardCreated } from '../../domain/card/card-created.event.js';
import { MAX_CARDS_PER_BOARD } from '../../domain/card/card.js';
import { AssigneeNotMemberError } from '../../domain/errors/assignee-not-member.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { WipLimitExceededError } from '../../domain/errors/wip-limit-exceeded.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { createKanbanTestKit, TEST_PROJECT_ID } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { CreateCardCommand } from './create-card.command.js';
import { CreateCardHandler } from './create-card.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '77777777-7777-4777-8777-777777777777';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const TODO_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DOING_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const FOREIGN_COLUMN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FIRST_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const SECOND_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';
const DOING_CARD_ID = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: TODO_ID, boardId: BOARD_ID, rank: 'G' });
  seedColumn(kit, { id: DOING_ID, boardId: BOARD_ID, rank: 'V', wipLimit: 1 });
  seedColumn(kit, { id: FOREIGN_COLUMN_ID, boardId: OTHER_BOARD_ID, rank: 'G' });
  const handler = new CreateCardHandler(
    kit.unitOfWork,
    kit.ids,
    kit.clock,
    kit.eventBus,
    kit.assignees,
  );
  return { kit, handler };
}

function create(columnId: string, extra: { afterCardId?: string; beforeCardId?: string } = {}) {
  return new CreateCardCommand(BOARD_ID, {
    columnId,
    title: 'Починить деплой',
    description: '',
    ...extra,
  });
}

describe('CreateCardHandler', () => {
  it('records the acting user as the actor of the created event', async () => {
    const { kit, handler } = setup();

    await handler.execute(
      new CreateCardCommand(
        BOARD_ID,
        { columnId: TODO_ID, title: 'Починить деплой', description: '' },
        ACTOR_ID,
      ),
    );

    expect(kit.store.cardEvents.map((event) => event.actorId)).toEqual([ACTOR_ID]);
  });

  it('stores the card at the start of an empty column and returns its DTO', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(
      new CreateCardCommand(BOARD_ID, {
        columnId: TODO_ID,
        title: '  Починить деплой  ',
        description: 'Падает job сборки',
      }),
    );

    const id = SequentialIdGenerator.idAt(1);
    expect(dto).toMatchObject({
      id,
      boardId: BOARD_ID,
      columnId: TODO_ID,
      title: 'Починить деплой',
      description: 'Падает job сборки',
      version: 1,
      createdAt: FIXED_CLOCK_START.toISOString(),
    });
    expect(kit.store.cards.get(id)?.rank).toBe(dto.rank);
  });

  it('appends to the end of the column when no neighbour is named', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: FIRST_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });

    const dto = await handler.execute(create(TODO_ID));

    expect(dto.rank > 'G').toBe(true);
  });

  it('places the card between two named neighbours', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: FIRST_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });
    seedCard(kit, { id: SECOND_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'V' });

    const dto = await handler.execute(
      create(TODO_ID, { afterCardId: FIRST_ID, beforeCardId: SECOND_ID }),
    );

    expect(dto.rank > 'G' && dto.rank < 'V').toBe(true);
  });

  it('places the card right after a single named neighbour', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: FIRST_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });
    seedCard(kit, { id: SECOND_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'V' });

    const dto = await handler.execute(create(TODO_ID, { afterCardId: FIRST_ID }));

    expect(dto.rank > 'G' && dto.rank < 'V').toBe(true);
  });

  it('places the card at the head when only beforeCardId is named', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: FIRST_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });

    const dto = await handler.execute(create(TODO_ID, { beforeCardId: FIRST_ID }));

    expect(dto.rank < 'G').toBe(true);
  });

  it('writes a created card event and publishes CardCreated after the commit', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(create(TODO_ID));

    expect(kit.store.cardEvents).toEqual([
      {
        id: SequentialIdGenerator.idAt(2),
        cardId: dto.id,
        boardId: BOARD_ID,
        type: 'created',
        fromColumnId: null,
        toColumnId: TODO_ID,
        actorId: null,
        changedFields: [],
        occurredAt: FIXED_CLOCK_START,
      },
    ]);
    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new CardCreated(BOARD_ID, dto.id, TODO_ID)]);
  });

  it('locks the target column before reading it', async () => {
    const { kit, handler } = setup();

    await handler.execute(create(TODO_ID));

    expect(kit.store.lockedColumnIds).toEqual([TODO_ID]);
  });

  it('locks the board before the column so creation serialises with archiving the board', async () => {
    const { kit, handler } = setup();

    await handler.execute(create(TODO_ID));

    expect(kit.store.lockedBoardIds).toEqual([BOARD_ID]);
  });

  it('reports a missing board as not found without writing anything', async () => {
    const { kit, handler } = setup();
    kit.store.boards.delete(BOARD_ID);

    await expect(handler.execute(create(TODO_ID))).rejects.toThrow(NotFoundError);

    expect(kit.store.cards.size).toBe(0);
    expect(kit.store.lockedColumnIds).toEqual([]);
  });

  it('refuses a column that is at its WIP limit and leaves no trace', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: DOING_CARD_ID, boardId: BOARD_ID, columnId: DOING_ID, rank: 'G' });

    await expect(handler.execute(create(DOING_ID))).rejects.toThrow(WipLimitExceededError);

    expect(kit.store.cards.size).toBe(1);
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('refuses the card past the board limit', async () => {
    const { kit, handler } = setup();
    for (let index = 0; index < MAX_CARDS_PER_BOARD; index += 1) {
      seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });
    }

    await expect(handler.execute(create(TODO_ID))).rejects.toThrow(LimitExceededError);

    expect(kit.store.cards.size).toBe(MAX_CARDS_PER_BOARD);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('accepts the last card the board may hold', async () => {
    const { kit, handler } = setup();
    for (let index = 0; index < MAX_CARDS_PER_BOARD - 1; index += 1) {
      seedCard(kit, { id: crypto.randomUUID(), boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });
    }

    await handler.execute(create(TODO_ID));

    expect(kit.store.cards.size).toBe(MAX_CARDS_PER_BOARD);
  });

  it.each([
    ['an unknown column', '99999999-9999-4999-8999-999999999999'],
    ['a column of another board', FOREIGN_COLUMN_ID],
  ])('reports %s as not found', async (_label, columnId) => {
    const { kit, handler } = setup();

    await expect(handler.execute(create(columnId))).rejects.toThrow(NotFoundError);

    expect(kit.store.cards.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('rejects a neighbour that sits in another column', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: DOING_CARD_ID, boardId: BOARD_ID, columnId: DOING_ID, rank: 'G' });

    await expect(handler.execute(create(TODO_ID, { afterCardId: DOING_CARD_ID }))).rejects.toThrow(
      InvalidPositionError,
    );

    expect(kit.store.cards.size).toBe(1);
    expect(kit.store.cardEvents).toEqual([]);
  });

  it('rejects neighbours named in the wrong order', async () => {
    const { kit, handler } = setup();
    seedCard(kit, { id: FIRST_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'G' });
    seedCard(kit, { id: SECOND_ID, boardId: BOARD_ID, columnId: TODO_ID, rank: 'V' });

    await expect(
      handler.execute(create(TODO_ID, { afterCardId: SECOND_ID, beforeCardId: FIRST_ID })),
    ).rejects.toThrow(InvalidPositionError);
  });

  it('rejects a blank title and writes nothing', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(
        new CreateCardCommand(BOARD_ID, { columnId: TODO_ID, title: '   ', description: '' }),
      ),
    ).rejects.toThrow(InvalidNameError);

    expect(kit.store.cards.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });
});

describe('CreateCardHandler: assignee, labels and key', () => {
  const USER_ID = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';

  function withAssignee(extra: { assigneeId?: string | null; labels?: string[] }) {
    return new CreateCardCommand(BOARD_ID, {
      columnId: TODO_ID,
      title: 'Починить деплой',
      description: '',
      ...extra,
    });
  }

  it('stores the assignee and the labels and returns them', async () => {
    const { kit, handler } = setup();
    kit.assignees.allow(BOARD_ID, USER_ID);

    const dto = await handler.execute(
      withAssignee({ assigneeId: USER_ID, labels: [' backend ', 'срочно'] }),
    );

    expect(dto).toMatchObject({ assigneeId: USER_ID, labels: ['backend', 'срочно'] });
    expect(kit.store.cards.get(dto.id)).toMatchObject({
      assigneeId: USER_ID,
      labels: ['backend', 'срочно'],
    });
  });

  it('gives a card without them no assignee and no labels, and asks nobody about membership', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(create(TODO_ID));

    expect(dto).toMatchObject({ assigneeId: null, labels: [] });
    expect(kit.assignees.lookups).toEqual([]);
  });

  it('accepts an explicit null assignee without a membership lookup', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(withAssignee({ assigneeId: null }));

    expect(dto.assigneeId).toBeNull();
    expect(kit.assignees.lookups).toEqual([]);
  });

  it('issues consecutive project-wide numbers and keys from the project key', async () => {
    const { kit, handler } = setup();
    kit.store.projectKeys.set(TEST_PROJECT_ID, 'OMNI');

    const first = await handler.execute(create(TODO_ID));
    const second = await handler.execute(create(TODO_ID));

    expect([first.number, first.key]).toEqual([1, 'OMNI-1']);
    expect([second.number, second.key]).toEqual([2, 'OMNI-2']);
  });

  it('numbers cards of different boards of one project in one sequence', async () => {
    const { kit, handler } = setup();
    const first = await handler.execute(create(TODO_ID));

    const second = await handler.execute(
      new CreateCardCommand(OTHER_BOARD_ID, {
        columnId: FOREIGN_COLUMN_ID,
        title: 'Другая доска',
        description: '',
      }),
    );

    expect([first.number, second.number]).toEqual([1, 2]);
    expect(kit.store.cards.size).toBe(2);
  });

  it('rejects an assignee outside the organization and writes nothing', async () => {
    const { kit, handler } = setup();

    const outcome = handler.execute(withAssignee({ assigneeId: USER_ID }));

    await expect(outcome).rejects.toThrow(AssigneeNotMemberError);
    await expect(outcome).rejects.toThrow(NotFoundError);
    expect(kit.assignees.lookups).toEqual([{ boardId: BOARD_ID, userId: USER_ID }]);
    expect(kit.unitOfWork.committedRuns).toBe(0);
    expect(kit.store.cards.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['more than ten', Array.from({ length: 11 }, (_, index) => `l${String(index)}`)],
    ['a repeated one', ['bug', 'bug']],
    ['an empty one', ['   ']],
    ['one with U+0000', ['a\u0000b']],
    ['one over 32 characters', ['x'.repeat(33)]],
  ])('rejects labels with %s and writes nothing', async (_label, labels) => {
    const { kit, handler } = setup();

    await expect(handler.execute(withAssignee({ labels }))).rejects.toThrow(InvalidNameError);

    expect(kit.store.cards.size).toBe(0);
    expect(kit.eventBus.published).toEqual([]);
  });
});
