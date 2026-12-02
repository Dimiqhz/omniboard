import type { Board } from '../../domain/board/board.js';
import type { Card } from '../../domain/card/card.js';
import type { Column } from '../../domain/column/column.js';
import type { Project } from '../../domain/project/project.js';
import type { OrganizationPlanRecord } from '../billing/organization-plan.js';
import type { CardEventRecord } from '../kanban-unit-of-work.port.js';

interface KanbanSnapshot {
  readonly projects: Map<string, Project>;
  readonly organizationOfProject: Map<string, string>;
  readonly cardCounters: Map<string, number>;
  readonly boards: Map<string, Board>;
  readonly columns: Map<string, Column>;
  readonly cards: Map<string, Card>;
  readonly cardEvents: CardEventRecord[];
  readonly archivedBoardIds: Set<string>;
  readonly archivedColumnIds: Set<string>;
  readonly archivedCardIds: Set<string>;
}

export const DEFAULT_PROJECT_KEY = 'TST';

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
  projects = new Map<string, Project>();
  /** Key of each project; a project without an entry has the key `TST`. */
  projectKeys = new Map<string, string>();
  /** The last card number issued per project. */
  cardCounters = new Map<string, number>();
  /**
   * `projectId` → `organizationId`; an entry means the project exists and belongs to that
   * organization.
   */
  organizationOfProject = new Map<string, string>();
  organizationPlans = new Map<string, OrganizationPlanRecord>();
  /**
   * Locked organization ids in order, each followed by the board ids locked after it. Never rolled
   * back.
   */
  lockLog: string[] = [];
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

  /** Issues the project's next card number, as the database counter does. */
  nextCardNumber(projectId: string): number {
    const next = (this.cardCounters.get(projectId) ?? 0) + 1;
    this.cardCounters.set(projectId, next);
    return next;
  }

  projectKeyOf(projectId: string): string {
    return this.projectKeys.get(projectId) ?? DEFAULT_PROJECT_KEY;
  }

  /** Counts the organization's boards that are not archived. */
  countBoardsOf(organizationId: string): number {
    return [...this.boards.values()].filter(
      (board) => this.organizationOfProject.get(board.projectId) === organizationId,
    ).length;
  }

  snapshot(): KanbanSnapshot {
    return {
      projects: new Map(this.projects),
      organizationOfProject: new Map(this.organizationOfProject),
      cardCounters: new Map(this.cardCounters),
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
    this.projects = snapshot.projects;
    this.organizationOfProject = snapshot.organizationOfProject;
    this.cardCounters = snapshot.cardCounters;
    this.boards = snapshot.boards;
    this.columns = snapshot.columns;
    this.cards = snapshot.cards;
    this.cardEvents = snapshot.cardEvents;
    this.archivedBoardIds = snapshot.archivedBoardIds;
    this.archivedColumnIds = snapshot.archivedColumnIds;
    this.archivedCardIds = snapshot.archivedCardIds;
  }
}
