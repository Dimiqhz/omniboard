const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOARD_PATH = /^\/boards\/([^/]+)(?:\/cards\/([^/]+))?\/?$/;

export interface BoardRoute {
  readonly boardId: string;
  /** The card open in the side panel; null if the panel is closed. */
  readonly cardId: string | null;
}

/** Parses `/boards/:id` and `/boards/:id/cards/:cardId`; ids must be UUIDs. */
export function parseBoardRoute(pathname: string): BoardRoute | null {
  const match = BOARD_PATH.exec(pathname);
  const boardId = match?.[1];
  const cardId = match?.[2];
  if (boardId === undefined || !UUID.test(boardId)) return null;
  if (cardId !== undefined && !UUID.test(cardId)) return null;
  return { boardId, cardId: cardId ?? null };
}

export function boardPath(boardId: string, cardId?: string): string {
  return cardId === undefined ? `/boards/${boardId}` : `/boards/${boardId}/cards/${cardId}`;
}
