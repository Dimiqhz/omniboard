import { Board } from '../../domain/board/board.js';
import { Card } from '../../domain/card/card.js';
import { Column } from '../../domain/column/column.js';
import { TEST_PROJECT_ID, type KanbanTestKit } from './kanban-test-kit.fake.js';

const SEED_TIME = new Date('2026-11-01T08:00:00.000Z');

/** Puts a board directly into the store, bypassing handlers and events. */
export function seedBoard(kit: KanbanTestKit, id: string, name = 'Спринт 12'): Board {
  const board = new Board({
    id,
    projectId: TEST_PROJECT_ID,
    name,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  });
  kit.store.boards.set(id, board);
  return board;
}

export function seedColumn(
  kit: KanbanTestKit,
  input: { id: string; boardId: string; rank: string; name?: string; wipLimit?: number | null },
): Column {
  const column = new Column({
    id: input.id,
    boardId: input.boardId,
    name: input.name ?? input.id,
    wipLimit: input.wipLimit ?? null,
    rank: input.rank,
  });
  kit.store.columns.set(column.id, column);
  return column;
}

export function seedCard(
  kit: KanbanTestKit,
  input: { id: string; boardId: string; columnId: string; rank: string; version?: number },
): Card {
  const card = new Card({
    id: input.id,
    boardId: input.boardId,
    columnId: input.columnId,
    title: input.id,
    description: '',
    rank: input.rank,
    version: input.version ?? 1,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  });
  kit.store.cards.set(card.id, card);
  return card;
}
