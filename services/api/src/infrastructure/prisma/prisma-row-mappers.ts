import { Board } from '../../domain/board/board.js';
import { Card } from '../../domain/card/card.js';
import { Column } from '../../domain/column/column.js';
import type { CardEventRecord } from '../../application/kanban-unit-of-work.port.js';
import type {
  Board as BoardRow,
  Card as CardRow,
  CardEvent as CardEventRow,
  Column as ColumnRow,
  Prisma,
} from './generated/client.js';

/** Relations a card row needs to become a `Card`: its project's key. */
export const CARD_WITH_PROJECT_KEY = {
  board: { select: { project: { select: { key: true } } } },
} as const satisfies Prisma.CardInclude;

export type CardRowWithProjectKey = Prisma.CardGetPayload<{
  include: typeof CARD_WITH_PROJECT_KEY;
}>;

/** The only place where stored rows become domain entities and history records. */

export function toBoard(row: BoardRow): Board {
  return new Board({
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export function toColumn(row: ColumnRow): Column {
  return new Column({
    id: row.id,
    boardId: row.boardId,
    name: row.name,
    wipLimit: row.wipLimit,
    rank: row.rank,
  });
}

export function toCard(row: CardRow, projectKey: string): Card {
  return new Card({
    id: row.id,
    boardId: row.boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    rank: row.rank,
    number: row.number,
    projectKey,
    assigneeId: row.assigneeId,
    labels: row.labels,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

export function toCardWithProjectKey(row: CardRowWithProjectKey): Card {
  return toCard(row, row.board.project.key);
}

export function toCardEventRecord(row: CardEventRow): CardEventRecord {
  return {
    id: row.id,
    cardId: row.cardId,
    boardId: row.boardId,
    type: row.type,
    fromColumnId: row.fromColumnId,
    toColumnId: row.toColumnId,
    actorId: row.actorId,
    changedFields: row.changedFields,
    occurredAt: row.occurredAt,
  };
}
