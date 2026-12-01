import { Inject, Injectable } from '@nestjs/common';
import type {
  BoardView,
  Card as CardDto,
  CardEvent as CardEventDto,
  CardEventsPage,
} from '@omniboard/contracts';
import type { BoardReadModel } from '../../application/board-read-model.port.js';
import type { CardEventRecord } from '../../application/kanban-unit-of-work.port.js';
import { toBoardDto } from '../../application/boards/board-dto.js';
import { toCardDto } from '../../application/cards/card-dto.js';
import { toColumnDto } from '../../application/columns/column-dto.js';
import { MAX_CARDS_PER_BOARD } from '../../domain/card/card.js';
import { MAX_COLUMNS_PER_BOARD } from '../../domain/column/column.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import {
  CARD_WITH_PROJECT_KEY,
  toBoard,
  toCard,
  toCardWithProjectKey,
  toCardEventRecord,
  toColumn,
} from './prisma-row-mappers.js';

const CURSOR_SEPARATOR = '|';
const CURSOR_PATTERN =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

interface HistoryPosition {
  readonly occurredAt: Date;
  readonly id: string;
}

function encodeCursor(position: HistoryPosition): string {
  const text = `${position.occurredAt.toISOString()}${CURSOR_SEPARATOR}${position.id}`;
  return Buffer.from(text, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): HistoryPosition {
  const match = CURSOR_PATTERN.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  const [, occurredAt, id] = match ?? [];
  if (occurredAt === undefined || id === undefined) {
    throw new InvalidPositionError('History cursor is malformed.');
  }
  return { occurredAt: new Date(occurredAt), id };
}

function toCardEventDto(event: CardEventRecord): CardEventDto {
  return {
    id: event.id,
    cardId: event.cardId,
    type: event.type,
    fromColumnId: event.fromColumnId,
    toColumnId: event.toColumnId,
    actorId: event.actorId,
    changedFields: [...event.changedFields],
    occurredAt: event.occurredAt.toISOString(),
  };
}

@Injectable()
export class PrismaBoardReadModel implements BoardReadModel {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  /** Uses three queries regardless of board size: the board, its columns and its cards. */
  async getBoard(boardId: string): Promise<BoardView | null> {
    const board = await this.client.board.findFirst({
      where: { id: boardId, archivedAt: null },
      include: { project: { select: { key: true } } },
    });
    if (board === null) return null;
    const inBoard = { boardId, archivedAt: null };
    const [columns, cards] = await Promise.all([
      this.client.column.findMany({
        where: inBoard,
        orderBy: { rank: 'asc' },
        take: MAX_COLUMNS_PER_BOARD,
      }),
      this.client.card.findMany({
        where: inBoard,
        orderBy: { rank: 'asc' },
        take: MAX_CARDS_PER_BOARD,
      }),
    ]);
    return {
      board: toBoardDto(toBoard(board)),
      columns: columns.map((row) => toColumnDto(toColumn(row))),
      cards: cards.map((row) => toCardDto(toCard(row, board.project.key))),
    };
  }

  async getCard(boardId: string, cardId: string): Promise<CardDto | null> {
    const row = await this.client.card.findFirst({
      where: { id: cardId, boardId, archivedAt: null },
      include: CARD_WITH_PROJECT_KEY,
    });
    return row === null ? null : toCardDto(toCardWithProjectKey(row));
  }

  async getCardHistory(
    boardId: string,
    cardId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CardEventsPage | null> {
    const card = await this.client.card.findFirst({
      where: { id: cardId, boardId, archivedAt: null },
      select: { id: true },
    });
    if (card === null) return null;
    const after = cursor === undefined ? undefined : decodeCursor(cursor);
    const rows = await this.client.cardEvent.findMany({
      where: {
        cardId,
        ...(after === undefined
          ? {}
          : {
              OR: [
                { occurredAt: { gt: after.occurredAt } },
                { occurredAt: after.occurredAt, id: { gt: after.id } },
              ],
            }),
      },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => toCardEventDto(toCardEventRecord(row))),
      nextCursor: rows.length > limit && last !== undefined ? encodeCursor(last) : null,
    };
  }
}
