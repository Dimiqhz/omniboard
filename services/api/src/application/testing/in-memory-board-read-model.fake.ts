import type { BoardView, Card as CardDto, CardEventsPage } from '@omniboard/contracts';
import type { BoardReadModel } from '../board-read-model.port.js';
import { toBoardDto } from '../boards/board-dto.js';
import { toCardDto } from '../cards/card-dto.js';
import { toColumnDto } from '../columns/column-dto.js';
import { compareRanks, type InMemoryKanbanStore } from './in-memory-kanban-store.fake.js';

/**
 * Reads the store of the in-memory unit of work. A history cursor is the id of the previous page's
 * last event; an unknown cursor yields an empty page.
 */
export class InMemoryBoardReadModel implements BoardReadModel {
  constructor(private readonly store: InMemoryKanbanStore) {}

  getBoard(boardId: string): Promise<BoardView | null> {
    const board = this.store.boards.get(boardId);
    if (board === undefined) return Promise.resolve(null);
    const columns = [...this.store.columns.values()]
      .filter((column) => column.boardId === boardId)
      .sort((first, second) => compareRanks(first.rank, second.rank));
    const cards = [...this.store.cards.values()]
      .filter((card) => card.boardId === boardId)
      .sort((first, second) => compareRanks(first.rank, second.rank));
    return Promise.resolve({
      board: toBoardDto(board),
      columns: columns.map(toColumnDto),
      cards: cards.map(toCardDto),
    });
  }

  getCard(boardId: string, cardId: string): Promise<CardDto | null> {
    const card = this.store.cards.get(cardId);
    return Promise.resolve(card?.boardId === boardId ? toCardDto(card) : null);
  }

  getCardHistory(
    boardId: string,
    cardId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CardEventsPage | null> {
    if (this.store.cards.get(cardId)?.boardId !== boardId) return Promise.resolve(null);
    const events = this.store.cardEvents
      .filter((event) => event.cardId === cardId)
      .sort((first, second) => first.occurredAt.getTime() - second.occurredAt.getTime());
    const start = cursor === undefined ? 0 : events.findIndex((event) => event.id === cursor) + 1;
    const page = events.slice(start, start + limit);
    const hasMore = start + limit < events.length;
    return Promise.resolve({
      items: page.map((event) => ({
        id: event.id,
        cardId: event.cardId,
        type: event.type,
        fromColumnId: event.fromColumnId,
        toColumnId: event.toColumnId,
        actorId: event.actorId,
        changedFields: [...event.changedFields],
        occurredAt: event.occurredAt.toISOString(),
      })),
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    });
  }
}
