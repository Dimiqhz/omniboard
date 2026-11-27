import { describe, expect, it } from 'vitest';
import { CardUpdated } from '../../domain/card/card-updated.event.js';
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
  const handler = new UpdateCardHandler(kit.unitOfWork, kit.ids, kit.clock, kit.eventBus);
  return { kit, handler };
}

describe('UpdateCardHandler', () => {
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
