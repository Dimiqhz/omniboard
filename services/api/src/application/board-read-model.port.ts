import type { BoardView, Card, CardEventsPage } from '@omniboard/contracts';

/**
 * Client-facing reads returning contract DTOs, never domain entities. Archived boards, columns and
 * cards are invisible; `null` means "not found in this scope".
 */
export interface BoardReadModel {
  /** The whole board: columns and cards in rank order. */
  getBoard(boardId: string): Promise<BoardView | null>;

  /** A card within a board: a card of another board yields `null`. */
  getCard(boardId: string, cardId: string): Promise<Card | null>;

  /**
   * One page of the card history, oldest first; `cursor` is the previous page's `nextCursor` and
   * `limit` must already be at most `CARD_HISTORY_MAX_LIMIT`. Returns `null` when the card is not
   * in this board.
   */
  getCardHistory(
    boardId: string,
    cardId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CardEventsPage | null>;
}

export const BOARD_READ_MODEL = Symbol('BOARD_READ_MODEL');
