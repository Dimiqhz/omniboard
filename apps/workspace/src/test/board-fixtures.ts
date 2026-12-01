import type { BoardView, Card, Column, ProjectMember, ProjectSummary } from '@omniboard/contracts';
import { createTestEnvironment, jsonResponse } from './auth-fixtures';

/** Returns a valid UUID v4 for a number, as contract schemas check version and variant. */
export function uuid(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export const BOARD_ID = uuid(1);
export const PROJECT_ID = uuid(2);
export const ORGANIZATION_ID = uuid(3);
export const COLUMN_BACKLOG = uuid(11);
export const COLUMN_TODO = uuid(12);
export const COLUMN_DOING = uuid(13);
export const MEMBER_ANNA = uuid(21);
export const MEMBER_MAXIM = uuid(22);

const TIMESTAMP = '2026-11-30T10:00:00.000Z';

export const MEMBERS: readonly ProjectMember[] = [
  { id: MEMBER_ANNA, displayName: 'Анна Соколова', role: 'admin' },
  { id: MEMBER_MAXIM, displayName: 'Максим Одинцов', role: 'member' },
];

export const PROJECTS: readonly ProjectSummary[] = [
  {
    id: PROJECT_ID,
    organizationId: ORGANIZATION_ID,
    key: 'OMNI',
    name: 'Релиз 2.4',
    boards: [{ id: BOARD_ID, name: 'Спринт 18' }],
  },
];

export function makeColumn(
  id: string,
  name: string,
  rank: string,
  wipLimit: number | null,
): Column {
  return { id, boardId: BOARD_ID, name, wipLimit, rank };
}

export function makeCard(seed: number, columnId: string, overrides: Partial<Card> = {}): Card {
  return {
    id: uuid(1000 + seed),
    boardId: BOARD_ID,
    columnId,
    title: `Задача ${String(seed)}`,
    description: '',
    rank: `r${String(seed).padStart(5, '0')}`,
    number: seed,
    key: `OMNI-${String(seed)}`,
    assigneeId: null,
    labels: [],
    version: 1,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

export const DEFAULT_COLUMNS: readonly Column[] = [
  makeColumn(COLUMN_BACKLOG, 'Бэклог', 'a', null),
  makeColumn(COLUMN_TODO, 'К работе', 'b', 2),
  makeColumn(COLUMN_DOING, 'В работе', 'c', 1),
];

export function makeBoardView(columns: readonly Column[], cards: readonly Card[]): BoardView {
  return {
    board: {
      id: BOARD_ID,
      projectId: PROJECT_ID,
      name: 'Спринт 18',
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    },
    columns: [...columns],
    cards: [...cards],
  };
}

export interface ApiCall {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
  readonly signal: AbortSignal;
}

export type Responder = (call: ApiCall) => Response | Promise<Response>;

export interface BoardApiOptions {
  readonly view: BoardView;
  readonly onMove?: Responder;
  readonly onCreate?: Responder;
  readonly onUpdate?: Responder;
}

const CARD_PATH = /^\/boards\/[^/]+\/cards\/([^/]+)(\/move)?$/;

/** Fake board API: reads return fixtures, writes use the given responders (500 by default). */
export function createBoardApi(options: BoardApiOptions) {
  const calls: ApiCall[] = [];
  const failure = () => jsonResponse(500, { error: { code: 'INTERNAL', message: 'x' } });
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const path = new URL(request.url).pathname;
    const text = request.method === 'GET' ? '' : await request.text();
    const call: ApiCall = {
      method: request.method,
      path,
      body: text === '' ? null : (JSON.parse(text) as unknown),
      signal: request.signal,
    };
    calls.push(call);
    if (path === '/projects') return jsonResponse(200, { items: PROJECTS });
    if (path === `/projects/${PROJECT_ID}/members`) return jsonResponse(200, { items: MEMBERS });
    if (path === `/boards/${BOARD_ID}`) return jsonResponse(200, options.view);
    if (request.method === 'POST' && path === `/boards/${BOARD_ID}/cards`) {
      return (options.onCreate ?? failure)(call);
    }
    const match = CARD_PATH.exec(path);
    if (match?.[2] !== undefined) return (options.onMove ?? failure)(call);
    if (match !== null && request.method === 'PATCH') return (options.onUpdate ?? failure)(call);
    return jsonResponse(404, {});
  });
  return { fetchFn, calls, ...createTestEnvironment(fetchFn) };
}

/** Returns the recorded write requests, excluding GET reads. */
export function writeCalls(calls: readonly ApiCall[]): ApiCall[] {
  return calls.filter((call) => call.method !== 'GET');
}

export function movedCard(card: Card, columnId: string, rank: string): Card {
  return { ...card, columnId, rank, version: card.version + 1 };
}
