import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { rankBetween } from '../../domain/rank/fractional-rank.js';
import type { CardRankNeighbours, CardRepository } from '../kanban-unit-of-work.port.js';

/** Target position of a card, named by its neighbours; no neighbour means the end of the column. */
export interface CardPlacementRequest {
  readonly afterCardId?: string | undefined;
  readonly beforeCardId?: string | undefined;
}

/**
 * Computes the server-owned rank for a card placed next to the named neighbours in `columnId`. A
 * neighbour that is not in the column, or is the moved card (`movedCardId`), is an invalid
 * position.
 */
export async function rankForCardPlacement(
  cards: CardRepository,
  columnId: string,
  placement: CardPlacementRequest,
  movedCardId?: string,
): Promise<string> {
  const { afterCardId, beforeCardId } = placement;
  if (afterCardId === undefined && beforeCardId === undefined) {
    return rankBetween(await cards.findLastRank(columnId), null);
  }
  const after = afterCardId === undefined ? null : await neighboursOf(afterCardId);
  const before = beforeCardId === undefined ? null : await neighboursOf(beforeCardId);
  if (after !== null && before !== null) return rankBetween(after.rank, before.rank);
  if (after !== null) return rankBetween(after.rank, after.nextRank);
  return rankBetween(before?.previousRank ?? null, before?.rank ?? null);

  async function neighboursOf(neighbourId: string): Promise<CardRankNeighbours> {
    const neighbours =
      neighbourId === movedCardId ? null : await cards.findRankNeighbours(columnId, neighbourId);
    if (neighbours === null) {
      throw new InvalidPositionError('A neighbour card is not another card of the target column.');
    }
    return neighbours;
  }
}
