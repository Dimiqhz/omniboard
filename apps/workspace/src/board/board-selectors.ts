import { createSelector } from '@reduxjs/toolkit';
import type { Card, Column } from '@omniboard/contracts';
import type { RootState } from '../store/store';
import { boardApi } from './board-api';
import type { BoardState } from './board-state';
import { columnsAdapter } from './board-state';
import { matchesFilters, hasActiveFilters, type BoardFilters } from './board-filters';

const NO_CARD_IDS: readonly string[] = [];

type BoardSelector = ReturnType<typeof boardApi.endpoints.getBoard.select>;
const boardSelectors = new Map<string, BoardSelector>();

/**
 * Creates the RTK Query cache selector once per board; it is memoized and must not be recreated on
 * each read.
 */
export function selectBoardState(state: RootState, boardId: string): BoardState | undefined {
  let select = boardSelectors.get(boardId);
  if (select === undefined) {
    select = boardApi.endpoints.getBoard.select(boardId);
    boardSelectors.set(boardId, select);
  }
  return select(state).data;
}

export function selectColumn(
  state: RootState,
  boardId: string,
  columnId: string,
): Column | undefined {
  return selectBoardState(state, boardId)?.columns.entities[columnId];
}

export function selectCard(state: RootState, boardId: string, cardId: string): Card | undefined {
  return selectBoardState(state, boardId)?.cards.entities[cardId];
}

/** All cards of a column in order, ignoring filters; used for the counter and limit. */
export function selectColumnCardIds(
  state: RootState,
  boardId: string,
  columnId: string,
): readonly string[] {
  return selectBoardState(state, boardId)?.cardIdsByColumn[columnId] ?? NO_CARD_IDS;
}

/**
 * Cards of a column that pass the filters. Without filters returns the same array, stable while the
 * column is unchanged.
 */
export function selectVisibleCardIds(
  state: RootState,
  boardId: string,
  columnId: string,
  filters: BoardFilters,
): readonly string[] {
  const ids = selectColumnCardIds(state, boardId, columnId);
  if (!hasActiveFilters(filters)) return ids;
  const entities = selectBoardState(state, boardId)?.cards.entities;
  if (entities === undefined) return NO_CARD_IDS;
  return ids.filter((id) => {
    const card = entities[id];
    return card !== undefined && matchesFilters(card, filters);
  });
}

/** Unique labels of all board cards in alphabetical order, recomputed only when cards change. */
export const selectBoardLabels = createSelector(
  [(state: RootState, boardId: string) => selectBoardState(state, boardId)?.cards.entities],
  (entities): readonly string[] => {
    const labels = new Set<string>();
    for (const card of Object.values(entities ?? {})) {
      for (const label of card.labels) labels.add(label);
    }
    return [...labels].sort((first, second) => first.localeCompare(second, 'ru'));
  },
);

/** Columns in order; a new array only when the columns change, not when cards move. */
export const selectColumns = createSelector(
  [(state: RootState, boardId: string) => selectBoardState(state, boardId)?.columns],
  (columns): readonly Column[] =>
    columns === undefined ? [] : columnsAdapter.getSelectors().selectAll(columns),
);
