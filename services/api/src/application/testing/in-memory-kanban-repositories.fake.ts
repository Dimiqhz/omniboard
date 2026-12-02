import type { Board } from '../../domain/board/board.js';
import type { Card } from '../../domain/card/card.js';
import type { Column } from '../../domain/column/column.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import type {
  ProjectOrganizations,
  BoardRepository,
  CardEventRepository,
  CardRepository,
  ColumnRepository,
  KanbanRepositories,
  ProjectRepository,
} from '../kanban-unit-of-work.port.js';
import { compareRanks, type InMemoryKanbanStore } from './in-memory-kanban-store.fake.js';

function cardsInColumn(store: InMemoryKanbanStore, columnId: string): Card[] {
  return [...store.cards.values()]
    .filter((card) => card.columnId === columnId)
    .sort((first, second) => compareRanks(first.rank, second.rank));
}

function columnsOfBoard(store: InMemoryKanbanStore, boardId: string): Column[] {
  return [...store.columns.values()]
    .filter((column) => column.boardId === boardId)
    .sort((first, second) => compareRanks(first.rank, second.rank));
}

function assertRankFree(store: InMemoryKanbanStore, card: Card): void {
  const clash = cardsInColumn(store, card.columnId).some(
    (other) => other.id !== card.id && other.rank === card.rank,
  );
  if (clash) throw new VersionConflictError('Another card already holds this rank.');
}

function assertColumnRankFree(store: InMemoryKanbanStore, column: Column): void {
  const clash = columnsOfBoard(store, column.boardId).some(
    (other) => other.id !== column.id && other.rank === column.rank,
  );
  if (clash) throw new VersionConflictError('Another column already holds this rank.');
}

function boardRepository(store: InMemoryKanbanStore): BoardRepository {
  return {
    findById: (boardId) => Promise.resolve(store.boards.get(boardId) ?? null),
    findByIdForUpdate: (boardId) => {
      store.lockLog.push(`board:${boardId}`);
      store.lockedBoardIds.push(boardId);
      return Promise.resolve(store.boards.get(boardId) ?? null);
    },
    insert: (board: Board) => {
      store.boards.set(board.id, board);
      return Promise.resolve();
    },
    update: (board: Board) => {
      store.boards.set(board.id, board);
      return Promise.resolve();
    },
    archive: (boardId) => {
      store.boards.delete(boardId);
      store.archivedBoardIds.add(boardId);
      for (const column of columnsOfBoard(store, boardId)) {
        store.columns.delete(column.id);
        store.archivedColumnIds.add(column.id);
      }
      for (const card of [...store.cards.values()].filter((other) => other.boardId === boardId)) {
        store.cards.delete(card.id);
        store.archivedCardIds.add(card.id);
      }
      return Promise.resolve();
    },
  };
}

function columnRepository(store: InMemoryKanbanStore): ColumnRepository {
  return {
    lockForUpdate: (columnIds) => {
      store.lockedColumnIds.push(...[...columnIds].sort());
      return Promise.resolve();
    },
    findById: (boardId, columnId) => {
      const column = store.columns.get(columnId);
      return Promise.resolve(column?.boardId === boardId ? column : null);
    },
    listByBoard: (boardId) => Promise.resolve(columnsOfBoard(store, boardId)),
    insert: (column) => {
      assertColumnRankFree(store, column);
      store.columns.set(column.id, column);
      return Promise.resolve();
    },
    update: (column) => {
      assertColumnRankFree(store, column);
      store.columns.set(column.id, column);
      return Promise.resolve();
    },
    archive: (boardId, columnId) => {
      if (store.columns.get(columnId)?.boardId === boardId) {
        store.columns.delete(columnId);
        store.archivedColumnIds.add(columnId);
      }
      return Promise.resolve();
    },
  };
}

function cardRepository(store: InMemoryKanbanStore): CardRepository {
  return {
    findById: (boardId, cardId) => {
      const card = store.cards.get(cardId);
      return Promise.resolve(card?.boardId === boardId ? card : null);
    },
    countInColumn: (columnId) => Promise.resolve(cardsInColumn(store, columnId).length),
    countInBoard: (boardId) =>
      Promise.resolve([...store.cards.values()].filter((card) => card.boardId === boardId).length),
    findRankNeighbours: (columnId, cardId) => {
      const ordered = cardsInColumn(store, columnId);
      const index = ordered.findIndex((card) => card.id === cardId);
      const card = ordered[index];
      if (card === undefined) return Promise.resolve(null);
      return Promise.resolve({
        previousRank: ordered[index - 1]?.rank ?? null,
        rank: card.rank,
        nextRank: ordered[index + 1]?.rank ?? null,
      });
    },
    findLastRank: (columnId) =>
      Promise.resolve(cardsInColumn(store, columnId).at(-1)?.rank ?? null),
    insert: (card) => {
      assertRankFree(store, card);
      const projectId = store.boards.get(card.boardId)?.projectId;
      const stored =
        projectId === undefined
          ? card
          : card.withKey(store.nextCardNumber(projectId), store.projectKeyOf(projectId));
      store.cards.set(stored.id, stored);
      return Promise.resolve(stored);
    },
    update: (card, expectedVersion) => {
      if (store.cards.get(card.id)?.version !== expectedVersion) {
        throw new VersionConflictError('Card was changed by someone else.');
      }
      assertRankFree(store, card);
      store.cards.set(card.id, card);
      return Promise.resolve();
    },
    archive: (boardId, cardId) => {
      if (store.cards.get(cardId)?.boardId === boardId) {
        store.cards.delete(cardId);
        store.archivedCardIds.add(cardId);
      }
      return Promise.resolve();
    },
  };
}

function cardEventRepository(store: InMemoryKanbanStore): CardEventRepository {
  return {
    append: (event) => {
      store.cardEvents.push(event);
      return Promise.resolve();
    },
  };
}

function projectOrganizations(store: InMemoryKanbanStore): ProjectOrganizations {
  return {
    lockByProject: (projectId) => {
      const organizationId = store.organizationOfProject.get(projectId);
      const plan =
        organizationId === undefined ? undefined : store.organizationPlans.get(organizationId);
      if (organizationId === undefined || plan === undefined) return Promise.resolve(null);
      store.lockLog.push(`organization:${organizationId}`);
      return Promise.resolve({ organizationId, ...plan });
    },
    lockById: (organizationId) => {
      const plan = store.organizationPlans.get(organizationId);
      if (plan === undefined) return Promise.resolve(null);
      store.lockLog.push(`organization:${organizationId}`);
      return Promise.resolve({ organizationId, ...plan });
    },
  };
}

function projectRepository(store: InMemoryKanbanStore): ProjectRepository {
  return {
    existsByKey: (organizationId, key) =>
      Promise.resolve(
        [...store.projects.values()].some(
          (project) => project.organizationId === organizationId && project.key === key,
        ),
      ),
    insert: (project) => {
      store.projects.set(project.id, project);
      store.projectKeys.set(project.id, project.key);
      store.organizationOfProject.set(project.id, project.organizationId);
      return Promise.resolve();
    },
  };
}

export function createInMemoryRepositories(store: InMemoryKanbanStore): KanbanRepositories {
  return {
    organizations: projectOrganizations(store),
    usage: {
      countBoards: (organizationId) => Promise.resolve(store.countBoardsOf(organizationId)),
    },
    projects: projectRepository(store),
    boards: boardRepository(store),
    columns: columnRepository(store),
    cards: cardRepository(store),
    cardEvents: cardEventRepository(store),
  };
}
