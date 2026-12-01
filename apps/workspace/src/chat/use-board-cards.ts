import { useEffect, useMemo } from 'react';
import { shallowEqual } from 'react-redux';
import { boardApi } from '../board/board-api';
import { selectBoardState } from '../board/board-selectors';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import type { CardRef } from './card-ref';

/**
 * Loads board cards for message links, sharing the board page's query so an open board is not
 * fetched twice. Nothing is loaded while `isEnabled` is false.
 */
export function useBoardCards(boardIds: readonly string[], isEnabled: boolean): CardRef[] {
  const dispatch = useAppDispatch();
  const idsKey = boardIds.join(',');
  const stableIds = useMemo(() => (idsKey === '' ? [] : idsKey.split(',')), [idsKey]);

  useEffect(() => {
    if (!isEnabled) return;
    const subscriptions = stableIds.map((boardId) =>
      dispatch(boardApi.endpoints.getBoard.initiate(boardId)),
    );
    return () => {
      for (const subscription of subscriptions) subscription.unsubscribe();
    };
  }, [dispatch, isEnabled, stableIds]);

  const boards = useAppSelector(
    (state) => stableIds.map((boardId) => selectBoardState(state, boardId)),
    shallowEqual,
  );

  return useMemo(
    () =>
      boards.flatMap((board) =>
        board === undefined
          ? []
          : Object.values(board.cards.entities).map((card): CardRef => ({
              id: card.id,
              boardId: card.boardId,
              key: card.key,
              title: card.title,
            })),
      ),
    [boards],
  );
}
