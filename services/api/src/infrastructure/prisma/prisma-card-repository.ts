import type {
  CardRankNeighbours,
  CardRepository,
} from '../../application/kanban-unit-of-work.port.js';
import type { Card } from '../../domain/card/card.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import type { Prisma } from './generated/client.js';
import { CARD_WITH_PROJECT_KEY, toCardWithProjectKey } from './prisma-row-mappers.js';

export class PrismaCardRepository implements CardRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async findById(boardId: string, cardId: string): Promise<Card | null> {
    const row = await this.db.card.findFirst({
      where: { id: cardId, boardId, archivedAt: null },
      include: CARD_WITH_PROJECT_KEY,
    });
    return row === null ? null : toCardWithProjectKey(row);
  }

  countInColumn(columnId: string): Promise<number> {
    return this.db.card.count({ where: { columnId, archivedAt: null } });
  }

  countInBoard(boardId: string): Promise<number> {
    return this.db.card.count({ where: { boardId, archivedAt: null } });
  }

  async findRankNeighbours(columnId: string, cardId: string): Promise<CardRankNeighbours | null> {
    const current = await this.db.card.findFirst({
      where: { id: cardId, columnId, archivedAt: null },
      select: { rank: true },
    });
    if (current === null) return null;
    const inColumn = { columnId, archivedAt: null };
    const previous = await this.db.card.findFirst({
      where: { ...inColumn, rank: { lt: current.rank } },
      orderBy: { rank: 'desc' },
      select: { rank: true },
    });
    const next = await this.db.card.findFirst({
      where: { ...inColumn, rank: { gt: current.rank } },
      orderBy: { rank: 'asc' },
      select: { rank: true },
    });
    return {
      previousRank: previous?.rank ?? null,
      rank: current.rank,
      nextRank: next?.rank ?? null,
    };
  }

  async findLastRank(columnId: string): Promise<string | null> {
    const last = await this.db.card.findFirst({
      where: { columnId, archivedAt: null },
      orderBy: { rank: 'desc' },
      select: { rank: true },
    });
    return last?.rank ?? null;
  }

  async insert(card: Card): Promise<Card> {
    const row = await this.db.card.create({
      include: CARD_WITH_PROJECT_KEY,
      data: {
        id: card.id,
        boardId: card.boardId,
        columnId: card.columnId,
        title: card.title,
        description: card.description,
        rank: card.rank,
        assigneeId: card.assigneeId,
        labels: [...card.labels],
        version: card.version,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
      },
    });
    return toCardWithProjectKey(row);
  }

  async update(card: Card, expectedVersion: number): Promise<void> {
    const { count } = await this.db.card.updateMany({
      where: { id: card.id, version: expectedVersion, archivedAt: null },
      data: {
        columnId: card.columnId,
        title: card.title,
        description: card.description,
        rank: card.rank,
        assigneeId: card.assigneeId,
        labels: [...card.labels],
        version: card.version,
        updatedAt: card.updatedAt,
      },
    });
    if (count === 0) throw new VersionConflictError('Card was changed by someone else.');
  }

  async archive(boardId: string, cardId: string, archivedAt: Date): Promise<void> {
    await this.db.card.updateMany({
      where: { id: cardId, boardId, archivedAt: null },
      data: { archivedAt },
    });
  }
}
