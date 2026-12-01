import type { MoveCardRequest } from '@omniboard/contracts';
import type { BoardState } from './board-state';
import { checkWipLimit, neighboursAt } from './card-position';

export type MovePlan =
  | { readonly kind: 'noop' }
  | { readonly kind: 'blocked'; readonly message: string }
  | { readonly kind: 'move'; readonly request: MoveCardRequest; readonly index: number };

/**
 * Decides before any request whether a move is a no-op, rejected by the WIP limit (checked only on
 * column change) or sent. `index` is the position without the moved card; null means the end.
 */
export function planMove(
  state: BoardState,
  cardId: string,
  toColumnId: string,
  index: number | null,
): MovePlan {
  const card = state.cards.entities[cardId];
  const column = state.columns.entities[toColumnId];
  const targetIds = state.cardIdsByColumn[toColumnId];
  if (card === undefined || column === undefined || targetIds === undefined)
    return { kind: 'noop' };

  const withoutMoved = targetIds.filter((id) => id !== cardId);
  const wanted = index ?? withoutMoved.length;
  const targetIndex = Math.max(0, Math.min(wanted, withoutMoved.length));

  if (card.columnId === toColumnId) {
    if (targetIds.indexOf(cardId) === targetIndex) return { kind: 'noop' };
  } else {
    const verdict = checkWipLimit(column, targetIds.length);
    if (!verdict.allowed) return { kind: 'blocked', message: verdict.message };
  }
  return {
    kind: 'move',
    request: {
      toColumnId,
      ...neighboursAt(withoutMoved, targetIndex),
      expectedVersion: card.version,
    },
    index: targetIndex,
  };
}
