import { describe, expect, it } from 'vitest';
import { CardUpdated } from '../../domain/card/card-updated.event.js';
import { AssigneeNotMemberError } from '../../domain/errors/assignee-not-member.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { FIXED_CLOCK_START } from '../testing/fixed-clock.fake.js';
import { createKanbanTestKit } from '../testing/kanban-test-kit.fake.js';
import { seedBoard, seedCard, seedColumn } from '../testing/seed-kanban.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import { UpdateCardCommand } from './update-card.command.js';
import { UpdateCardHandler } from './update-card.handler.js';

const BOARD_ID = '33333333-3333-4333-8333-333333333333';
const ACTOR_ID = '77777777-7777-4777-8777-777777777777';
const OTHER_BOARD_ID = '44444444-4444-4444-8444-444444444444';
const COLUMN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_COLUMN_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CARD_ID = 'f1f1f1f1-f1f1-4f1f-8f1f-f1f1f1f1f1f1';
const FOREIGN_CARD_ID = 'f2f2f2f2-f2f2-4f2f-8f2f-f2f2f2f2f2f2';

function setup() {
  const kit = createKanbanTestKit();
  seedBoard(kit, BOARD_ID);
  seedBoard(kit, OTHER_BOARD_ID);
  seedColumn(kit, { id: COLUMN_ID, boardId: BOARD_ID, rank: 'G' });
  seedColumn(kit, { id: OTHER_COLUMN_ID, boardId: OTHER_BOARD_ID, rank: 'G' });
  seedCard(kit, { id: CARD_ID, boardId: BOARD_ID, columnId: COLUMN_ID, rank: 'G', version: 3 });
  seedCard(kit, {
    id: FOREIGN_CARD_ID,
    boardId: OTHER_BOARD_ID,
    columnId: OTHER_COLUMN_ID,
    rank: 'G',
  });
  const handler = new UpdateCardHandler(
    kit.unitOfWork,
    kit.ids,
    kit.clock,
    kit.eventBus,
    kit.assignees,
  );
  return { kit, handler };
}

describe('UpdateCardHandler', () => {
  it('records the acting user as the actor of the updated event', async () => {
    const { kit, handler } = setup();

    await handler.execute(
      new UpdateCardCommand(
        BOARD_ID,
        CARD_ID,
        { title: 'Другое название', expectedVersion: 3 },
        ACTOR_ID,
      ),
    );

    expect(kit.store.cardEvents.map((event) => event.actorId)).toEqual([ACTOR_ID]);
  });

  it('changes the title, bumps the version and returns the DTO', async () => {
    const { kit, handler } = setup();
    kit.clock.advanceMs(60_000);

    const dto = await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, { title: ' Новый заголовок ', expectedVersion: 3 }),
    );

    expect(dto).toMatchObject({ id: CARD_ID, title: 'Новый заголовок', version: 4 });
    expect(dto.updatedAt).toBe(new Date(FIXED_CLOCK_START.getTime() + 60_000).toISOString());
    expect(kit.store.cards.get(CARD_ID)?.title).toBe('Новый заголовок');
  });

  it('writes an updated event with the names of the changed fields only', async () => {
    const { kit, handler } = setup();

    await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, {
        title: 'Новый заголовок',
        description: 'Секретное описание',
        expectedVersion: 3,
      }),
    );

    expect(kit.store.cardEvents).toEqual([
      {
        id: SequentialIdGenerator.idAt(1),
        cardId: CARD_ID,
        boardId: BOARD_ID,
        type: 'updated',
        fromColumnId: null,
        toColumnId: null,
        actorId: null,
        changedFields: ['title', 'description'],
        occurredAt: FIXED_CLOCK_START,
      },
    ]);
    expect(JSON.stringify(kit.store.cardEvents)).not.toContain('Секретное описание');
  });

  it('publishes CardUpdated after the commit', async () => {
    const { kit, handler } = setup();

    await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, {
        description: 'Шаги воспроизведения',
        expectedVersion: 3,
      }),
    );

    expect(kit.unitOfWork.committedRuns).toBe(1);
    expect(kit.eventBus.published).toEqual([new CardUpdated(BOARD_ID, CARD_ID, ['description'])]);
  });

  it('accepts clearing the description', async () => {
    const { handler } = setup();

    const dto = await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, { description: '', expectedVersion: 3 }),
    );

    expect(dto.description).toBe('');
    expect(dto.version).toBe(4);
  });

  it('rejects a stale version without changing the card or recording events', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(
        new UpdateCardCommand(BOARD_ID, CARD_ID, { title: 'Чужая правка', expectedVersion: 2 }),
      ),
    ).rejects.toThrow(VersionConflictError);

    expect(kit.store.cards.get(CARD_ID)?.version).toBe(3);
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('does not write or publish when nothing changes', async () => {
    const { kit, handler } = setup();

    const dto = await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, { expectedVersion: 3 }),
    );

    expect(dto.version).toBe(3);
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it('rejects a blank title and keeps the old one', async () => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(
        new UpdateCardCommand(BOARD_ID, CARD_ID, { title: '  ', expectedVersion: 3 }),
      ),
    ).rejects.toThrow(InvalidNameError);

    expect(kit.store.cards.get(CARD_ID)?.title).toBe(CARD_ID);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['an unknown card', BOARD_ID, '99999999-9999-4999-8999-999999999999'],
    ['a card of another board', BOARD_ID, FOREIGN_CARD_ID],
    ['an unknown board', '99999999-9999-4999-8999-999999999999', CARD_ID],
  ])('reports %s as not found', async (_label, boardId, cardId) => {
    const { kit, handler } = setup();

    await expect(
      handler.execute(
        new UpdateCardCommand(boardId, cardId, { title: 'Заголовок', expectedVersion: 1 }),
      ),
    ).rejects.toThrow(NotFoundError);

    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });
});

describe('UpdateCardHandler: assignee and labels', () => {
  const USER_ID = '5f1c0e9a-7b24-4d3e-8a61-2c9d4b7e0f13';
  const ASSIGNED_CARD_ID = 'f3f3f3f3-f3f3-4f3f-8f3f-f3f3f3f3f3f3';

  function update(changes: { assigneeId?: string | null; labels?: string[]; title?: string }) {
    return new UpdateCardCommand(BOARD_ID, CARD_ID, { ...changes, expectedVersion: 3 });
  }

  it('assigns a member, bumps the version and names the field in the event', async () => {
    const { kit, handler } = setup();
    kit.assignees.allow(BOARD_ID, USER_ID);

    const dto = await handler.execute(update({ assigneeId: USER_ID }));

    expect(dto).toMatchObject({ assigneeId: USER_ID, version: 4 });
    expect(kit.store.cardEvents.map((event) => event.changedFields)).toEqual([['assigneeId']]);
  });

  it('clears the assignee with null without a membership lookup', async () => {
    const { kit, handler } = setup();
    seedCard(kit, {
      id: ASSIGNED_CARD_ID,
      boardId: BOARD_ID,
      columnId: COLUMN_ID,
      rank: 'V',
      assigneeId: USER_ID,
    });

    const dto = await handler.execute(
      new UpdateCardCommand(BOARD_ID, ASSIGNED_CARD_ID, { assigneeId: null, expectedVersion: 1 }),
    );

    expect(dto.assigneeId).toBeNull();
    expect(kit.assignees.lookups).toEqual([]);
  });

  it('replaces the labels and clears them with an empty list', async () => {
    const { kit, handler } = setup();

    const replaced = await handler.execute(update({ labels: [' bug ', 'backend'] }));
    const cleared = await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, { labels: [], expectedVersion: 4 }),
    );

    expect(replaced.labels).toEqual(['bug', 'backend']);
    expect(cleared.labels).toEqual([]);
    expect(kit.store.cardEvents.map((event) => event.changedFields)).toEqual([
      ['labels'],
      ['labels'],
    ]);
  });

  it('keeps the assignee and the labels when only the title changes', async () => {
    const { kit, handler } = setup();
    kit.assignees.allow(BOARD_ID, USER_ID);
    await handler.execute(update({ assigneeId: USER_ID, labels: ['bug'] }));

    const dto = await handler.execute(
      new UpdateCardCommand(BOARD_ID, CARD_ID, { title: 'Другое', expectedVersion: 4 }),
    );

    expect(dto).toMatchObject({ assigneeId: USER_ID, labels: ['bug'], title: 'Другое' });
  });

  it('keeps the number and the key of the card through an update', async () => {
    const { handler } = setup();

    const dto = await handler.execute(update({ title: 'Другое' }));

    expect(dto).toMatchObject({ number: 1, key: 'TST-1' });
  });

  it('rejects an assignee outside the organization and leaves the card as it was', async () => {
    const { kit, handler } = setup();

    await expect(handler.execute(update({ assigneeId: USER_ID }))).rejects.toThrow(
      AssigneeNotMemberError,
    );

    expect(kit.store.cards.get(CARD_ID)).toMatchObject({ assigneeId: null, version: 3 });
    expect(kit.store.cardEvents).toEqual([]);
    expect(kit.eventBus.published).toEqual([]);
  });

  it.each([
    ['more than ten', Array.from({ length: 11 }, (_, index) => `l${String(index)}`)],
    ['a repeated one', ['bug', 'bug']],
    ['one with U+0000', ['a\u0000b']],
    ['one over 32 characters', ['x'.repeat(33)]],
  ])('rejects labels with %s and leaves the card as it was', async (_label, labels) => {
    const { kit, handler } = setup();

    await expect(handler.execute(update({ labels }))).rejects.toThrow(InvalidNameError);

    expect(kit.store.cards.get(CARD_ID)).toMatchObject({ labels: [], version: 3 });
  });
});
