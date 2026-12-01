import { useMemo } from 'react';
import { selectIsCardPending } from './board-slice';
import { cardsApi } from './board-api';
import { describeCardError } from './board-errors';
import { selectBoardState } from './board-selectors';
import { planMove } from './move-plan';
import { checkWipLimit } from './card-position';
import { useStableCallback } from './use-stable-callback';
import { useToast } from '../shared/ui/toast-context';
import { useAppDispatch, useAppStore } from '../store/hooks';

export interface CardActions {
  /**
   * `index` is the position without the card itself; null means the end. Pre-request refusals and
   * errors are shown as notifications.
   */
  readonly moveCard: (cardId: string, toColumnId: string, index: number | null) => Promise<void>;
  /** Creates a card at the end of the column; returns true if it was created. */
  readonly createCard: (columnId: string, title: string) => Promise<boolean>;
}

/** Board card actions: WIP limit check, request and failure notification. */
export function useCardActions(boardId: string): CardActions {
  const store = useAppStore();
  const dispatch = useAppDispatch();
  const { showToast } = useToast();

  const moveCard = useStableCallback(
    async (cardId: string, toColumnId: string, index: number | null) => {
      const state = store.getState();
      const board = selectBoardState(state, boardId);
      if (board === undefined || selectIsCardPending(state, cardId)) return;
      const plan = planMove(board, cardId, toColumnId, index);
      if (plan.kind === 'noop') return;
      if (plan.kind === 'blocked') {
        showToast({ text: plan.message, tone: 'danger' });
        return;
      }
      try {
        await dispatch(
          cardsApi.endpoints.moveCard.initiate({
            boardId,
            cardId,
            request: plan.request,
            index: plan.index,
          }),
        ).unwrap();
      } catch (error) {
        showToast({ text: describeCardError(error, 'move'), tone: 'danger' });
      }
    },
  );

  const createCard = useStableCallback(async (columnId: string, title: string) => {
    const board = selectBoardState(store.getState(), boardId);
    const column = board?.columns.entities[columnId];
    const ids = board?.cardIdsByColumn[columnId];
    if (column === undefined || ids === undefined) return false;
    const verdict = checkWipLimit(column, ids.length);
    if (!verdict.allowed) {
      showToast({ text: verdict.message, tone: 'danger' });
      return false;
    }
    const lastId = ids[ids.length - 1];
    try {
      await dispatch(
        cardsApi.endpoints.createCard.initiate({
          boardId,
          request: {
            columnId,
            title,
            description: '',
            ...(lastId === undefined ? {} : { afterCardId: lastId }),
          },
        }),
      ).unwrap();
      return true;
    } catch (error) {
      showToast({ text: describeCardError(error, 'create'), tone: 'danger' });
      return false;
    }
  });

  return useMemo(() => ({ moveCard, createCard }), [moveCard, createCard]);
}
