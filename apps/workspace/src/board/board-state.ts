import { createEntityAdapter, type Draft, type EntityState } from '@reduxjs/toolkit';
import type { Board, BoardView, Card, Column, UpdateCardRequest } from '@omniboard/contracts';

/**
 * A board in the RTK Query cache: entities by id and card order per column, stored as id lists. A
 * moved card holds a temporary index until the server assigns its rank; the state is mutated inside
 * `updateQueryData` immer recipes.
 */
export interface BoardState {
  board: Board;
  columns: EntityState<Column, string>;
  cards: EntityState<Card, string>;
  cardIdsByColumn: Record<string, string[]>;
}

function compareByRank(first: { readonly rank: string }, second: { readonly rank: string }) {
  if (first.rank === second.rank) return 0;
  return first.rank < second.rank ? -1 : 1;
}

export const columnsAdapter = createEntityAdapter<Column>({ sortComparer: compareByRank });
export const cardsAdapter = createEntityAdapter<Card>();

export function normalizeBoard(view: BoardView): BoardState {
  const cardIdsByColumn: Record<string, string[]> = {};
  for (const column of view.columns) cardIdsByColumn[column.id] = [];
  for (const card of [...view.cards].sort(compareByRank)) {
    cardIdsByColumn[card.columnId]?.push(card.id);
  }
  return {
    board: view.board,
    columns: columnsAdapter.setAll(columnsAdapter.getInitialState(), view.columns),
    cards: cardsAdapter.setAll(cardsAdapter.getInitialState(), view.cards),
    cardIdsByColumn,
  };
}

function removeFromColumns(state: Draft<BoardState>, cardId: string): void {
  for (const ids of Object.values(state.cardIdsByColumn)) {
    const index = ids.indexOf(cardId);
    if (index !== -1) ids.splice(index, 1);
  }
}

/**
 * Optimistically places the card in the column at `index` (at the end if out of range) until the
 * server responds.
 */
export function applyOptimisticMove(
  state: Draft<BoardState>,
  cardId: string,
  toColumnId: string,
  index: number,
): void {
  const card = state.cards.entities[cardId];
  const target = state.cardIdsByColumn[toColumnId];
  if (card === undefined || target === undefined) return;
  removeFromColumns(state, cardId);
  const clamped = Math.max(0, Math.min(index, target.length));
  target.splice(clamped, 0, cardId);
  card.columnId = toColumnId;
}

/** Applies card field edits optimistically; only the server sets version and rank. */
export function applyOptimisticUpdate(
  state: Draft<BoardState>,
  cardId: string,
  request: UpdateCardRequest,
): void {
  const card = state.cards.entities[cardId];
  if (card === undefined) return;
  if (request.title !== undefined) card.title = request.title;
  if (request.description !== undefined) card.description = request.description;
  if (request.assigneeId !== undefined) card.assigneeId = request.assigneeId;
  if (request.labels !== undefined) card.labels = request.labels;
}

function insertionIndexByRank(state: Draft<BoardState>, ids: readonly string[], card: Card) {
  const index = ids.findIndex((id) => {
    const other = state.cards.entities[id];
    return other !== undefined && compareByRank(card, other) < 0;
  });
  return index === -1 ? ids.length : index;
}

/**
 * Applies a card from the server, replacing its data and placing it by rank among its neighbours.
 */
export function applyCardFromServer(state: Draft<BoardState>, card: Card): void {
  const target = state.cardIdsByColumn[card.columnId];
  if (target === undefined) return;
  removeFromColumns(state, card.id);
  cardsAdapter.upsertOne(state.cards, card);
  target.splice(insertionIndexByRank(state, target, card), 0, card.id);
}

export type RemoteCardOutcome = 'applied' | 'stale' | 'unknown-column';

/**
 * Applies another user's move only if it is newer than the cached card, ignoring late events and
 * own echoes. A column missing from the cache means the board must be refetched.
 */
export function applyRemoteCard(state: Draft<BoardState>, card: Card): RemoteCardOutcome {
  if (state.cardIdsByColumn[card.columnId] === undefined) return 'unknown-column';
  const current = state.cards.entities[card.id];
  if (current !== undefined && card.version <= current.version) return 'stale';
  applyCardFromServer(state, card);
  return 'applied';
}
