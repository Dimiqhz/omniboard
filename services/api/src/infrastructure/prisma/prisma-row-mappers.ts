import { Board } from '../../domain/board/board.js';
import { Card } from '../../domain/card/card.js';
import { Column } from '../../domain/column/column.js';
import type { CardEventRecord } from '../../application/kanban-unit-of-work.port.js';
import type {
  Board as BoardRow,
  Card as CardRow,
  CardEvent as CardEventRow,
  Column as ColumnRow,
} from './generated/client.js';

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

export function toCard(row: CardRow): Card {
  return new Card({
    id: row.id,
    boardId: row.boardId,
    columnId: row.columnId,
    title: row.title,
    description: row.description,
    rank: row.rank,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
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
