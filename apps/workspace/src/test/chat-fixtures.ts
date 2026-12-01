import {
  REALTIME_SCHEMA_VERSION,
  type BoardView,
  type ChannelSummary,
  type ChatMessage,
  type ProjectMember,
} from '@omniboard/contracts';
import { SESSION, createTestEnvironment, jsonResponse } from './auth-fixtures';
import { MEMBER_MAXIM, PROJECT_ID, PROJECTS, makeBoardView, uuid } from './board-fixtures';

const v = REALTIME_SCHEMA_VERSION;
const TIMESTAMP_MS = Date.parse('2026-11-30T10:00:00.000Z');
const HISTORY_PAGE = 50;

export const SELF_ID = SESSION.user.id;
export const MEMBER_TIMUR = uuid(24);
export const CHANNEL_RELEASE = uuid(31);
export const CHANNEL_GENERAL = uuid(32);
export const CHANNEL_DIRECT = uuid(33);

export const CHAT_MEMBERS: readonly ProjectMember[] = [
  { id: SELF_ID, displayName: SESSION.user.displayName, role: 'admin' },
  { id: MEMBER_MAXIM, displayName: 'Максим Одинцов', role: 'member' },
  { id: MEMBER_TIMUR, displayName: 'Тимур Хасанов', role: 'member' },
];

export function makeChannel(
  id: string,
  name: string,
  overrides: Partial<ChannelSummary> = {},
): ChannelSummary {
  return {
    id,
    kind: 'project',
    projectId: PROJECT_ID,
    name,
    peerUserId: null,
    lastSeq: 0,
    unread: 0,
    mentionCount: 0,
    ...overrides,
  };
}

export function makeMessage(
  channelId: string,
  seq: number,
  overrides: Partial<ChatMessage> = {},
): ChatMessage {
  return {
    id: uuid(5000 + seq),
    channelId,
    seq,
    authorId: MEMBER_MAXIM,
    clientMessageId: uuid(6000 + seq),
    body: `Сообщение ${String(seq)}`,
    mentions: [],
    cardIds: [],
    createdAt: new Date(TIMESTAMP_MS + seq * 60_000).toISOString(),
    ...overrides,
  };
}

/** Returns channel messages with `seq` from `from` to `to` inclusive. */
export function messagesRange(channelId: string, from: number, to: number): ChatMessage[] {
  return Array.from({ length: to - from + 1 }, (_unused, index) =>
    makeMessage(channelId, from + index),
  );
}

export const chatMessageEvent = (message: ChatMessage) => ({
  v,
  channelId: message.channelId,
  message,
});
export const chatActivityEvent = (channelId: string, seq: number, isMention = false) => ({
  v,
  channelId,
  seq,
  isMention,
});
export const chatTypingEvent = (channelId: string, userId: string, displayName: string) => ({
  v,
  channelId,
  userId,
  displayName,
});

export interface ChatCall {
  readonly method: string;
  readonly path: string;
  readonly search: URLSearchParams;
  readonly body: unknown;
}

export interface ChatApiOptions {
  readonly projectChannels?: readonly ChannelSummary[];
  readonly directChannels?: readonly ChannelSummary[];
  /** Channel messages in ascending `seq` order; pages are served by the `before`/`after` rules. */
  readonly messages?: Readonly<Record<string, readonly ChatMessage[]>>;
  readonly view?: BoardView;
  readonly members?: readonly ProjectMember[];
  /** Response to opening a direct channel; 500 by default. */
  readonly onOpenDirect?: (userId: string) => Response;
  /** Response to a history request; by default a page by the paging rules. */
  readonly onHistory?: (channelId: string, search: URLSearchParams) => Response | undefined;
  /** Response to marking as read; by default the position is accepted as is. */
  readonly onRead?: (channelId: string, seq: number) => Response | undefined;
}

function historyPage(all: readonly ChatMessage[], search: URLSearchParams) {
  const before = search.get('before');
  const after = search.get('after');
  if (after !== null) {
    const newer = all.filter((message) => message.seq > Number(after));
    return { items: newer.slice(0, HISTORY_PAGE), hasMore: newer.length > HISTORY_PAGE };
  }
  const older = before === null ? all : all.filter((message) => message.seq < Number(before));
  return { items: older.slice(-HISTORY_PAGE), hasMore: older.length > HISTORY_PAGE };
}

/**
 * Fake chat and board API: lists, history by `before`/`after` and read marks; all requests are
 * recorded.
 */
export function createChatApi(options: ChatApiOptions = {}) {
  const calls: ChatCall[] = [];
  const view = options.view ?? makeBoardView([], []);
  const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    const url = new URL(request.url);
    const path = url.pathname;
    const text = request.method === 'GET' ? '' : await request.text();
    const body: unknown = text === '' ? null : JSON.parse(text);
    calls.push({ method: request.method, path, search: url.searchParams, body });

    if (path === '/projects') return jsonResponse(200, { items: PROJECTS });
    if (path === `/projects/${PROJECT_ID}/members`) {
      return jsonResponse(200, { items: options.members ?? CHAT_MEMBERS });
    }
    if (path === `/projects/${PROJECT_ID}/channels`) {
      return jsonResponse(200, { items: options.projectChannels ?? [] });
    }
    if (path === '/channels/direct' && request.method === 'GET') {
      return jsonResponse(200, { items: options.directChannels ?? [] });
    }
    if (path === '/channels/direct') {
      const userId = (body as { userId: string }).userId;
      return options.onOpenDirect?.(userId) ?? jsonResponse(500, {});
    }
    const history = /^\/channels\/([^/]+)\/messages$/.exec(path);
    if (history?.[1] !== undefined) {
      const channelId = history[1];
      const custom = options.onHistory?.(channelId, url.searchParams);
      if (custom !== undefined) return custom;
      return jsonResponse(200, historyPage(options.messages?.[channelId] ?? [], url.searchParams));
    }
    const read = /^\/channels\/([^/]+)\/read$/.exec(path);
    if (read?.[1] !== undefined) {
      const seq = (body as { seq: number }).seq;
      const custom = options.onRead?.(read[1], seq);
      return custom ?? jsonResponse(200, { channelId: read[1], lastReadSeq: seq });
    }
    if (path === `/boards/${view.board.id}`) return jsonResponse(200, view);
    return jsonResponse(404, {});
  });
  return {
    fetchFn,
    calls,
    ...createTestEnvironment(fetchFn),
    /** Returns requests with the given method and path, in the order sent. */
    callsTo: (method: string, pathPattern: RegExp) =>
      calls.filter((call) => call.method === method && pathPattern.test(call.path)),
  };
}
