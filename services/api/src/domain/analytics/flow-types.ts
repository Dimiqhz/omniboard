/** A non-archived board column as used by flow metrics. */
export interface FlowColumn {
  readonly id: string;
  readonly boardId: string;
  readonly name: string;
  /** Sort key, compared by code unit like `COLLATE "C"` in the database. */
  readonly rank: string;
  readonly wipLimit: number | null;
}

/** A card with its current state; archived cards are included. */
export interface FlowCard {
  readonly id: string;
  readonly boardId: string;
  /** The column the card is in now. */
  readonly columnId: string;
  readonly createdAt: Date;
  readonly archivedAt: Date | null;
  readonly assigneeId: string | null;
}

/** A card event that sets the card's column: creation or a move. */
export interface FlowEvent {
  readonly id: string;
  readonly cardId: string;
  readonly type: 'created' | 'moved';
  readonly fromColumnId: string | null;
  readonly toColumnId: string | null;
  readonly occurredAt: Date;
}

/** The two columns of a board that define the metrics. */
export interface BoardStages {
  readonly boardId: string;
  readonly firstColumnId: string;
  /** `null` when the board has a single column, so nothing can be completed. */
  readonly doneColumnId: string | null;
}
