import type { Board } from '../../domain/board/board.js';
import type { Card } from '../../domain/card/card.js';
import type { Column } from '../../domain/column/column.js';
import type { CardEventRecord } from '../kanban-unit-of-work.port.js';

interface KanbanSnapshot {
  readonly boards: Map<string, Board>;
  readonly columns: Map<string, Column>;
  readonly cards: Map<string, Card>;
  readonly cardEvents: CardEventRecord[];
  readonly archivedBoardIds: Set<string>;
  readonly archivedColumnIds: Set<string>;
  readonly archivedCardIds: Set<string>;
}

/** Plain code-unit comparison, the same order as PostgreSQL with `COLLATE "C"`. */
export function compareRanks(first: string, second: string): number {
  if (first < second) return -1;
  return first > second ? 1 : 0;
}

/**
 * Data behind the in-memory fakes. The maps hold non-archived rows only; archived ids are kept in
 * the `archived*` sets so soft deletes can be observed.
 */
export class InMemoryKanbanStore {
  projectIds = new Set<string>();
  boards = new Map<string, Board>();
  columns = new Map<string, Column>();
  cards = new Map<string, Card>();
  cardEvents: CardEventRecord[] = [];
  archivedBoardIds = new Set<string>();
  archivedColumnIds = new Set<string>();
  archivedCardIds = new Set<string>();
  /** Every id passed to a column lock, in lock order; never rolled back. */
  lockedColumnIds: string[] = [];
  /** Every board id locked for update; never rolled back. */
  lockedBoardIds: string[] = [];

  snapshot(): KanbanSnapshot {
    return {
      boards: new Map(this.boards),
      columns: new Map(this.columns),
      cards: new Map(this.cards),
      cardEvents: [...this.cardEvents],
      archivedBoardIds: new Set(this.archivedBoardIds),
      archivedColumnIds: new Set(this.archivedColumnIds),
      archivedCardIds: new Set(this.archivedCardIds),
    };
  }

  restore(snapshot: KanbanSnapshot): void {
    this.boards = snapshot.boards;
    this.columns = snapshot.columns;
    this.cards = snapshot.cards;
    this.cardEvents = snapshot.cardEvents;
    this.archivedBoardIds = snapshot.archivedBoardIds;
    this.archivedColumnIds = snapshot.archivedColumnIds;
    this.archivedCardIds = snapshot.archivedCardIds;
  }
}
