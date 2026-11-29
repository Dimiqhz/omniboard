import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MoveCardHandler } from '../../src/application/cards/move-card.handler.js';
import { MoveCardCommand } from '../../src/application/cards/move-card.command.js';
import {
  BOARD_READ_MODEL,
  type BoardReadModel,
} from '../../src/application/board-read-model.port.js';
import {
  KANBAN_UNIT_OF_WORK,
  type CardEventRecord,
  type KanbanUnitOfWork,
} from '../../src/application/kanban-unit-of-work.port.js';
import { FixedClock } from '../../src/application/testing/fixed-clock.fake.js';
import { RecordingEventBus } from '../../src/application/testing/recording-event-bus.fake.js';
import { Board } from '../../src/domain/board/board.js';
import { Card } from '../../src/domain/card/card.js';
import { Column } from '../../src/domain/column/column.js';
import { InvalidPositionError } from '../../src/domain/errors/invalid-position.error.js';
import { NotFoundError } from '../../src/domain/errors/not-found.error.js';
import { VersionConflictError } from '../../src/domain/errors/version-conflict.error.js';
import { WipLimitExceededError } from '../../src/domain/errors/wip-limit-exceeded.error.js';
import {
  APP_CONFIG,
  parseAppConfig,
  type AppConfig,
} from '../../src/infrastructure/config/app-config.js';
import type { PrismaClient } from '../../src/infrastructure/prisma/generated/client.js';
import { PRISMA_CLIENT } from '../../src/infrastructure/prisma/prisma-client.provider.js';
import { PrismaModule } from '../../src/infrastructure/prisma/prisma.module.js';
import { TEST_AUTH_ENV } from './support/test-auth-env.js';

const NOW = new Date('2026-11-26T09:00:00.000Z');

function databaseUrl(): string {
  const url = process.env['DATABASE_URL'];
  if (url === undefined || url === '') {
    throw new Error(
      'DATABASE_URL is required: apply the migrations (prisma migrate deploy) first.',
    );
  }
  return url;
}

function testConfig(): AppConfig {
  return parseAppConfig({
    ...TEST_AUTH_ENV,
    NODE_ENV: 'test',
    API_PORT: '3000',
    DATABASE_URL: databaseUrl(),
    REDIS_URL: 'redis://127.0.0.1:6379',
  });
}

/** Awaits a rejection and returns it for assertions on the error class. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
}

describe('Prisma kanban unit of work and read model (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaClient;
  let unitOfWork: KanbanUnitOfWork;
  let readModel: BoardReadModel;
  let organizationId: string;
  let projectId: string;
  const boardIds: string[] = [];

  async function createBoard(): Promise<string> {
    const board = await prisma.board.create({ data: { projectId, name: 'Доска' } });
    boardIds.push(board.id);
    return board.id;
  }

  function column(boardId: string, rank: string, wipLimit: number | null = null): Column {
    return new Column({ id: randomUUID(), boardId, name: `Колонка ${rank}`, wipLimit, rank });
  }

  function card(boardId: string, columnId: string, rank: string, version = 1): Card {
    return new Card({
      id: randomUUID(),
      boardId,
      columnId,
      title: `Карточка ${rank}`,
      description: '',
      rank,
      version,
      createdAt: NOW,
      updatedAt: NOW,
    });
  }

  async function seed(columns: readonly Column[], cards: readonly Card[]): Promise<void> {
    await unitOfWork.run(async (repositories) => {
      for (const item of columns) await repositories.columns.insert(item);
      for (const item of cards) await repositories.cards.insert(item);
    });
  }

  function eventRecord(boardId: string, cardId: string, occurredAt: Date): CardEventRecord {
    return {
      id: randomUUID(),
      cardId,
      boardId,
      type: 'updated',
      fromColumnId: null,
      toColumnId: null,
      actorId: null,
      changedFields: ['title'],
      occurredAt,
    };
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({ imports: [PrismaModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(testConfig())
      .compile();
    await moduleRef.init();
    prisma = moduleRef.get<PrismaClient>(PRISMA_CLIENT);
    unitOfWork = moduleRef.get<KanbanUnitOfWork>(KANBAN_UNIT_OF_WORK);
    readModel = moduleRef.get<BoardReadModel>(BOARD_READ_MODEL);
    const organization = await prisma.organization.create({
      data: { name: 'Организация', slug: `kanban-${randomUUID()}` },
    });
    organizationId = organization.id;
    const project = await prisma.project.create({
      data: { organizationId, key: 'KAN', name: 'Проект' },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await prisma.card.deleteMany({ where: { boardId: { in: boardIds } } });
    await prisma.project.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await moduleRef.close();
  });

  describe('concurrent MoveCard into a column with one free slot', () => {
    it('lets exactly one move in and rejects the other with WipLimitExceededError', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const target = column(boardId, 'a2', 2);
      const inTarget = card(boardId, target.id, 'a1');
      const first = card(boardId, source.id, 'a1');
      const second = card(boardId, source.id, 'a2');
      await seed([source, target], [inTarget, first, second]);
      const handler = new MoveCardHandler(
        unitOfWork,
        { next: () => randomUUID() },
        new FixedClock(),
        new RecordingEventBus(),
      );
      const move = (cardId: string) =>
        handler.execute(
          new MoveCardCommand(boardId, cardId, { toColumnId: target.id, expectedVersion: 1 }),
        );

      const outcomes = await Promise.allSettled([move(first.id), move(second.id)]);

      const fulfilled = outcomes.filter((outcome) => outcome.status === 'fulfilled');
      const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(WipLimitExceededError);
      expect(await prisma.card.count({ where: { columnId: target.id } })).toBe(2);
      expect(await prisma.cardEvent.count({ where: { boardId, type: 'moved' } })).toBe(1);
    });

    it('does not deadlock when transactions lock the same columns in opposite orders', async () => {
      const boardId = await createBoard();
      const first = column(boardId, 'a1');
      const second = column(boardId, 'a2');
      await seed([first, second], []);
      const lock = (ids: readonly string[]) =>
        unitOfWork.run(async ({ columns }) => {
          await columns.lockForUpdate(ids);
          await columns.update(first.update({ name: 'Занята' }).column);
          await columns.update(second.update({ name: 'Занята' }).column);
        });

      const outcomes = await Promise.allSettled([
        lock([first.id, second.id]),
        lock([second.id, first.id]),
      ]);

      expect(outcomes.map((outcome) => outcome.status)).toEqual(['fulfilled', 'fulfilled']);
    });
  });

  describe('unit of work', () => {
    it('rolls back every write, card events included, when the work fails', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);
      const created = card(boardId, source.id, 'a2');
      const failure = new Error('boom');

      const error = await rejectionOf(
        unitOfWork.run(async ({ cards, cardEvents }) => {
          await cards.insert(created);
          await cardEvents.append(eventRecord(boardId, created.id, NOW));
          await cardEvents.append(eventRecord(boardId, existing.id, NOW));
          throw failure;
        }),
      );

      expect(error).toBe(failure);
      expect(await prisma.card.count({ where: { id: created.id } })).toBe(0);
      expect(await prisma.cardEvent.count({ where: { boardId } })).toBe(0);
    });

    it('commits the writes of the work and returns its result', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const created = card(boardId, source.id, 'a1');

      const result = await unitOfWork.run(async ({ columns, cards, cardEvents }) => {
        await columns.insert(source);
        await cards.insert(created);
        await cardEvents.append(eventRecord(boardId, created.id, NOW));
        return 'done';
      });

      expect(result).toBe('done');
      expect(await prisma.cardEvent.count({ where: { cardId: created.id } })).toBe(1);
      expect(await prisma.card.count({ where: { id: created.id } })).toBe(1);
    });

    it('throws VersionConflictError for a stale card version', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);
      const next = existing.update({ title: 'Новое название' }, 1, NOW).card;

      const error = await rejectionOf(unitOfWork.run(({ cards }) => cards.update(next, 5)));

      expect(error).toBeInstanceOf(VersionConflictError);
      expect((await readModel.getCard(boardId, existing.id))?.title).toBe(existing.title);
    });

    it('stores a card update whose version matches', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);
      const next = existing.update({ title: 'Новое название' }, 1, NOW).card;

      await unitOfWork.run(({ cards }) => cards.update(next, 1));

      const stored = await readModel.getCard(boardId, existing.id);
      expect(stored).toMatchObject({ title: 'Новое название', version: 2 });
    });

    it('turns a rank clash in a column into VersionConflictError, not a database error', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      await seed([source], [card(boardId, source.id, 'a1')]);

      const error = await rejectionOf(
        unitOfWork.run(({ cards }) => cards.insert(card(boardId, source.id, 'a1'))),
      );

      expect(error).toBeInstanceOf(VersionConflictError);
    });

    it('turns a missing column into NotFoundError', async () => {
      const boardId = await createBoard();

      const error = await rejectionOf(
        unitOfWork.run(({ cards }) => cards.insert(card(boardId, randomUUID(), 'a1'))),
      );

      expect(error).toBeInstanceOf(NotFoundError);
    });

    it('turns an update of a vanished board into NotFoundError', async () => {
      const ghost = new Board({
        id: randomUUID(),
        projectId,
        name: 'Нет такой',
        createdAt: NOW,
        updatedAt: NOW,
      });

      const error = await rejectionOf(unitOfWork.run(({ boards }) => boards.update(ghost)));

      expect(error).toBeInstanceOf(NotFoundError);
    });

    it('lets an error that is not a known database failure through untouched', async () => {
      const failure = new RangeError('not a prisma error');

      const error = await rejectionOf(unitOfWork.run(() => Promise.reject(failure)));

      expect(error).toBe(failure);
    });

    it('finds neighbours, the last rank and counts over non-archived cards only', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const cards = [
        card(boardId, source.id, 'a1'),
        card(boardId, source.id, 'a2'),
        card(boardId, source.id, 'a3'),
      ];
      const [first, middle, last] = cards as [Card, Card, Card];
      await seed([source], cards);
      await unitOfWork.run(({ cards: repository }) => repository.archive(boardId, last.id, NOW));

      const result = await unitOfWork.run(async ({ cards: repository }) => ({
        neighbours: await repository.findRankNeighbours(source.id, middle.id),
        firstNeighbours: await repository.findRankNeighbours(source.id, first.id),
        lastRank: await repository.findLastRank(source.id),
        inColumn: await repository.countInColumn(source.id),
        inBoard: await repository.countInBoard(boardId),
        archived: await repository.findById(boardId, last.id),
      }));

      expect(result.neighbours).toEqual({ previousRank: 'a1', rank: 'a2', nextRank: null });
      expect(result.firstNeighbours).toEqual({ previousRank: null, rank: 'a1', nextRank: 'a2' });
      expect(result.lastRank).toBe('a2');
      expect(result.inColumn).toBe(2);
      expect(result.inBoard).toBe(2);
      expect(result.archived).toBeNull();
    });

    it('does not find a card or column through another board', async () => {
      const boardId = await createBoard();
      const otherBoardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);

      const found = await unitOfWork.run(async ({ columns, cards }) => ({
        card: await cards.findById(otherBoardId, existing.id),
        column: await columns.findById(otherBoardId, source.id),
      }));

      expect(found).toEqual({ card: null, column: null });
    });
  });

  describe('board read model', () => {
    it('returns columns and cards in rank order, not insertion order', async () => {
      const boardId = await createBoard();
      const late = column(boardId, 'b1');
      const early = column(boardId, 'a1');
      const cardLate = card(boardId, early.id, 'a3');
      const cardEarly = card(boardId, early.id, 'a1');
      const cardMiddle = card(boardId, early.id, 'a2');
      await seed([late, early], [cardLate, cardEarly, cardMiddle]);

      const view = await readModel.getBoard(boardId);

      expect(view?.columns.map((item) => item.id)).toEqual([early.id, late.id]);
      expect(view?.cards.map((item) => item.id)).toEqual([
        cardEarly.id,
        cardMiddle.id,
        cardLate.id,
      ]);
      expect(view?.board).toMatchObject({ id: boardId, projectId, name: 'Доска' });
    });

    it('returns null for an unknown board', async () => {
      expect(await readModel.getBoard(randomUUID())).toBeNull();
    });

    it('hides archived columns and cards and frees their ranks', async () => {
      const boardId = await createBoard();
      const kept = column(boardId, 'a1');
      const dropped = column(boardId, 'a2');
      const keptCard = card(boardId, kept.id, 'a1');
      const droppedCard = card(boardId, kept.id, 'a2');
      await seed([kept, dropped], [keptCard, droppedCard]);

      await unitOfWork.run(async ({ columns, cards }) => {
        await cards.archive(boardId, droppedCard.id, NOW);
        await columns.archive(boardId, dropped.id, NOW);
      });
      await seed([column(boardId, 'a2')], [card(boardId, kept.id, 'a2')]);

      const view = await readModel.getBoard(boardId);
      expect(view?.columns).toHaveLength(2);
      expect(view?.columns.map((item) => item.id)).not.toContain(dropped.id);
      expect(view?.cards.map((item) => item.id)).not.toContain(droppedCard.id);
      expect(await readModel.getCard(boardId, droppedCard.id)).toBeNull();
    });

    it('hides an archived board with its columns and cards but keeps card history', async () => {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);
      await unitOfWork.run(({ cardEvents }) =>
        cardEvents.append(eventRecord(boardId, existing.id, NOW)),
      );

      await unitOfWork.run(({ boards }) => boards.archive(boardId, NOW));

      expect(await readModel.getBoard(boardId)).toBeNull();
      expect(await readModel.getCard(boardId, existing.id)).toBeNull();
      expect(await readModel.getCardHistory(boardId, existing.id, undefined, 10)).toBeNull();
      expect(await prisma.cardEvent.count({ where: { cardId: existing.id } })).toBe(1);
      expect(await prisma.column.count({ where: { boardId, archivedAt: { not: null } } })).toBe(1);
      expect(await prisma.card.count({ where: { boardId, archivedAt: { not: null } } })).toBe(1);
    });

    it('returns a card only within its own board', async () => {
      const boardId = await createBoard();
      const otherBoardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);

      expect(await readModel.getCard(boardId, existing.id)).toMatchObject({ id: existing.id });
      expect(await readModel.getCard(otherBoardId, existing.id)).toBeNull();
    });
  });

  describe('card history', () => {
    async function seedHistory(): Promise<{ boardId: string; cardId: string; eventIds: string[] }> {
      const boardId = await createBoard();
      const source = column(boardId, 'a1');
      const existing = card(boardId, source.id, 'a1');
      await seed([source], [existing]);
      const sameMoment = new Date(NOW.getTime() + 1_000);
      const events = [
        eventRecord(boardId, existing.id, NOW),
        eventRecord(boardId, existing.id, sameMoment),
        eventRecord(boardId, existing.id, sameMoment),
        eventRecord(boardId, existing.id, new Date(NOW.getTime() + 2_000)),
      ];
      await unitOfWork.run(async ({ cardEvents }) => {
        for (const event of events) await cardEvents.append(event);
      });
      const ordered = [...events].sort(
        (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id),
      );
      return { boardId, cardId: existing.id, eventIds: ordered.map((event) => event.id) };
    }

    it('pages oldest first by (occurred_at, id) without losing or repeating events', async () => {
      const { boardId, cardId, eventIds } = await seedHistory();

      const first = await readModel.getCardHistory(boardId, cardId, undefined, 2);
      const second = await readModel.getCardHistory(
        boardId,
        cardId,
        first?.nextCursor ?? undefined,
        2,
      );

      expect(first?.items.map((item) => item.id)).toEqual(eventIds.slice(0, 2));
      expect(first?.nextCursor).toEqual(expect.any(String));
      expect(second?.items.map((item) => item.id)).toEqual(eventIds.slice(2));
      expect(second?.nextCursor).toBeNull();
    });

    it('returns no cursor when the last page is exactly full', async () => {
      const { boardId, cardId, eventIds } = await seedHistory();

      const page = await readModel.getCardHistory(boardId, cardId, undefined, eventIds.length);

      expect(page?.items).toHaveLength(eventIds.length);
      expect(page?.nextCursor).toBeNull();
    });

    it('maps a history row to the contract shape', async () => {
      const { boardId, cardId } = await seedHistory();

      const page = await readModel.getCardHistory(boardId, cardId, undefined, 1);

      const item = page?.items[0];
      expect(item).toEqual({
        id: item?.id ?? '',
        cardId,
        type: 'updated',
        fromColumnId: null,
        toColumnId: null,
        actorId: null,
        changedFields: ['title'],
        occurredAt: NOW.toISOString(),
      });
    });

    it('rejects a cursor this module did not issue with InvalidPositionError', async () => {
      const { boardId, cardId } = await seedHistory();

      const error = await rejectionOf(
        readModel.getCardHistory(boardId, cardId, 'not-a-cursor', 10),
      );

      expect(error).toBeInstanceOf(InvalidPositionError);
    });

    it('returns null for a card of another board', async () => {
      const { cardId } = await seedHistory();
      const otherBoardId = await createBoard();

      expect(await readModel.getCardHistory(otherBoardId, cardId, undefined, 10)).toBeNull();
    });
  });
});
