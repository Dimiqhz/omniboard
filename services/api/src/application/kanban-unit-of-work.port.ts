import type { Board } from '../domain/board/board.js';
import type { Card } from '../domain/card/card.js';
import type { Column } from '../domain/column/column.js';
import type { Project } from '../domain/project/project.js';
import type { OrganizationPlanRecord } from './billing/organization-plan.js';
import type { BoardUsageReader } from './billing/plan-usage.port.js';

/**
 * Repository lookups see non-archived rows only; "delete" means archiving (`archived_at`), so rank
 * uniqueness and counters cover non-archived rows.
 */
export interface BoardRepository {
  findById(boardId: string): Promise<Board | null>;

  /**
   * Finds the board and locks its row until the transaction ends. This serialises changes to the
   * set and order of columns, protecting the column limit and rank uniqueness.
   */
  findByIdForUpdate(boardId: string): Promise<Board | null>;

  insert(board: Board): Promise<void>;

  update(board: Board): Promise<void>;

  /** Archives the board together with its columns and cards. */
  archive(boardId: string, archivedAt: Date): Promise<void>;
}

export interface ColumnRepository {
  /**
   * Locks the column rows until the transaction ends, in ascending id order to avoid deadlocks.
   * Nonexistent ids are skipped.
   */
  lockForUpdate(columnIds: readonly string[]): Promise<void>;

  /** A column within a board: a column of another board yields `null`. */
  findById(boardId: string, columnId: string): Promise<Column | null>;

  /** Columns of the board in ascending rank order; at most `MAX_COLUMNS_PER_BOARD`. */
  listByBoard(boardId: string): Promise<readonly Column[]>;

  insert(column: Column): Promise<void>;

  update(column: Column): Promise<void>;

  archive(boardId: string, columnId: string, archivedAt: Date): Promise<void>;
}

/** The rank of a card and of its immediate neighbours in the same column. */
export interface CardRankNeighbours {
  readonly previousRank: string | null;
  readonly rank: string;
  readonly nextRank: string | null;
}

export interface CardRepository {
  /** A card within a board, with its project key; a card of another board yields `null`. */
  findById(boardId: string, cardId: string): Promise<Card | null>;

  countInColumn(columnId: string): Promise<number>;

  countInBoard(boardId: string): Promise<number>;

  /** Ranks of the card and its neighbours in the column; `null` if the card is not in it. */
  findRankNeighbours(columnId: string, cardId: string): Promise<CardRankNeighbours | null>;

  /** The greatest rank in the column; `null` for an empty column. */
  findLastRank(columnId: string): Promise<string | null>;

  /**
   * Stores a new card and returns it with the project key and the number issued by the project
   * (sequential in insertion order, never reused).
   */
  insert(card: Card): Promise<Card>;

  /**
   * Stores the next state of the card if its stored version equals `expectedVersion`, otherwise
   * throws `VersionConflictError`.
   */
  update(card: Card, expectedVersion: number): Promise<void>;

  archive(boardId: string, cardId: string, archivedAt: Date): Promise<void>;
}

export type CardEventType = 'created' | 'updated' | 'moved';

/** One row of card history; keeps names of changed fields, never their values. */
export interface CardEventRecord {
  readonly id: string;
  readonly cardId: string;
  readonly boardId: string;
  readonly type: CardEventType;
  readonly fromColumnId: string | null;
  readonly toColumnId: string | null;
  readonly actorId: string | null;
  readonly changedFields: readonly string[];
  readonly occurredAt: Date;
}

export interface CardEventRepository {
  append(event: CardEventRecord): Promise<void>;
}

export interface ProjectOrganizationPlan extends OrganizationPlanRecord {
  readonly organizationId: string;
}

export interface ProjectOrganizations {
  /**
   * Locks the row of the organization owning the project until the transaction ends and returns its
   * purchased plan, or `null` if there is no such project. Must be taken before any board row lock.
   */
  lockByProject(projectId: string): Promise<ProjectOrganizationPlan | null>;

  lockById(organizationId: string): Promise<ProjectOrganizationPlan | null>;
}

/** Projects of an organization; call `existsByKey` under the organization row lock. */
export interface ProjectRepository {
  existsByKey(organizationId: string, key: string): Promise<boolean>;

  insert(project: Project): Promise<void>;
}

export interface KanbanRepositories {
  readonly organizations: ProjectOrganizations;
  readonly usage: BoardUsageReader;
  readonly projects: ProjectRepository;
  readonly boards: BoardRepository;
  readonly columns: ColumnRepository;
  readonly cards: CardRepository;
  readonly cardEvents: CardEventRepository;
}

export interface KanbanUnitOfWork {
  /**
   * Runs `work` in one transaction: commits and returns its result, or rolls back all writes and
   * rethrows on error. Events are published after it returns.
   */
  run<T>(work: (repositories: KanbanRepositories) => Promise<T>): Promise<T>;
}

export const KANBAN_UNIT_OF_WORK = Symbol('KANBAN_UNIT_OF_WORK');
