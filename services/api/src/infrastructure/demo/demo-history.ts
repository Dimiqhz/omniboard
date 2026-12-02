export interface DemoActor {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
}

export interface DemoColumn {
  readonly id: string;
  readonly name: string;
  readonly rank: string;
  readonly wipLimit: number | null;
}

export interface DemoCard {
  readonly id: string;
  readonly columnId: string;
  readonly title: string;
  readonly description: string;
  readonly rank: string;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly archivedAt: Date | null;
  /** The person responsible; `null` for cards nobody took. */
  readonly assigneeId: string | null;
}

export interface DemoEvent {
  readonly id: string;
  readonly cardId: string;
  readonly type: 'created' | 'moved' | 'updated';
  readonly fromColumnId: string | null;
  readonly toColumnId: string | null;
  readonly actorId: string;
  readonly changedFields: readonly string[];
  readonly occurredAt: Date;
}

/** History of one board, as returned by `generateDemoHistory` and written by the seed command. */
export interface DemoHistory {
  readonly actors: readonly DemoActor[];
  readonly columns: readonly DemoColumn[];
  readonly cards: readonly DemoCard[];
  /** Ordered by `(occurredAt, id)`. */
  readonly events: readonly DemoEvent[];
}
