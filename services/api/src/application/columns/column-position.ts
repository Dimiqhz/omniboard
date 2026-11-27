import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import type { Column } from '../../domain/column/column.js';
import { rankBetween } from '../../domain/rank/fractional-rank.js';

/**
 * Target position of a column, named by its neighbours; no neighbour means the end of the board.
 */
export interface ColumnPlacement {
  readonly afterColumnId?: string;
  readonly beforeColumnId?: string;
}

export function hasPlacement(placement: ColumnPlacement): boolean {
  return placement.afterColumnId !== undefined || placement.beforeColumnId !== undefined;
}

/**
 * Computes the rank for a column placed next to the named neighbours. `others` are the board's
 * other columns in rank order; a neighbour not among them, including the moved column itself, is an
 * invalid position.
 */
export function rankForPlacement(others: readonly Column[], placement: ColumnPlacement): string {
  const afterIndex = indexOfNeighbour(others, placement.afterColumnId);
  const beforeIndex = indexOfNeighbour(others, placement.beforeColumnId);
  if (afterIndex !== null && beforeIndex !== null) {
    return rankBetween(rankAt(others, afterIndex), rankAt(others, beforeIndex));
  }
  if (afterIndex !== null) {
    return rankBetween(rankAt(others, afterIndex), rankAt(others, afterIndex + 1));
  }
  if (beforeIndex !== null) {
    return rankBetween(rankAt(others, beforeIndex - 1), rankAt(others, beforeIndex));
  }
  return rankBetween(rankAt(others, others.length - 1), null);
}

function indexOfNeighbour(others: readonly Column[], columnId: string | undefined): number | null {
  if (columnId === undefined) return null;
  const index = others.findIndex((column) => column.id === columnId);
  if (index === -1) {
    throw new InvalidPositionError('A neighbour column is not another column of this board.');
  }
  return index;
}

function rankAt(columns: readonly Column[], index: number): string | null {
  return columns[index]?.rank ?? null;
}
