export const ROUTES = {
  board: '/board',
  chat: '/chat',
} as const;

/** The page the application root leads to. */
export const DEFAULT_ROUTE = ROUTES.board;
