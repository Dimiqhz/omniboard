import {
  chatMessageSchema,
  type ChatMessage,
  type ChatMessagesPage,
  type IntentAck,
  type Room,
} from '@omniboard/contracts';
import { createLatestThrottle, type LatestThrottle } from '../realtime/latest-throttle';
import { createObservableValue, type ReadableValue } from '../realtime/observable-value';
import type { RealtimeClient, RealtimeMessage } from '../realtime/realtime-client';
import { api } from '../store/api';
import type { AppDispatch, RootState } from '../store/store';
import { chatApi, type ChatHistoryArgs } from './chat-api';
import {
  channelActivity,
  channelClosed,
  channelOpened,
  historyLoaded,
  messageFailed,
  messageQueued,
  messageReceived,
  messageRetrying,
  olderFailed,
  olderRequested,
  readAcknowledged,
  timelineFailed,
  timelineRequested,
} from './chat-slice';
import { lastSeqOf, type OutboxEntry } from './chat-state';
import {
  MALFORMED_ANSWER_MESSAGE,
  NO_ANSWER_MESSAGE,
  OFFLINE_MESSAGE,
  describeSendFailure,
} from './chat-send-errors';

/** If the server does not acknowledge a send within this time, the message is marked as unsent. */
export const ACK_TIMEOUT_MS = 10_000;
/** The typing indicator expires if no new event arrives from the person within this time. */
export const TYPING_TTL_MS = 5000;
/**
 * Minimum interval between typing events; the server forwards them only once every 2 seconds
 * (`CHAT_TYPING_THROTTLE_MS` in the API).
 */
export const TYPING_SEND_INTERVAL_MS = 3000;
/** The read position is sent to the server at most once per this interval, in milliseconds. */
export const READ_THROTTLE_MS = 1000;
/**
 * Window in milliseconds within which several reasons to refresh the channel lists are coalesced
 * into one request.
 */
export const CHANNELS_REFETCH_COALESCE_MS = 150;
const CATCH_UP_MAX_PAGES = 10;

export type TypingByChannel = ReadonlyMap<string, readonly string[]>;

export interface MessageDraft {
  readonly body: string;
  readonly mentions: readonly string[];
  readonly cardIds: readonly string[];
}

export interface ChatRealtime {
  /** Who is currently typing in each channel (names, excluding the current user). */
  readonly typing: ReadableValue<TypingByChannel>;
  /** Subscribes to events; creating the object itself has no side effects. */
  readonly start: () => void;
  /** Reverses `start`: leaves the room and removes the subscription and timers. */
  readonly dispose: () => void;
  /**
   * Opens a channel: joins its room and loads the latest history page, or catches up an already
   * loaded timeline.
   */
  readonly openChannel: (channelId: string) => void;
  readonly closeChannel: () => void;
  /** Reloads the open channel's timeline after a load error. */
  readonly reloadChannel: (channelId: string) => void;
  /** Loads the page older than the first loaded message. */
  readonly loadOlder: (channelId: string) => void;
  readonly send: (channelId: string, draft: MessageDraft) => void;
  /** Retries an unsent message with the same `clientMessageId`, so no duplicate is created. */
  readonly retry: (clientMessageId: string) => void;
  readonly notifyTyping: (channelId: string) => void;
  /** Reports the last visible message of a channel; the read position is sent to the server. */
  readonly markRead: (channelId: string, seq: number) => void;
}

export interface ChatRealtimeDeps {
  readonly client: RealtimeClient;
  readonly dispatch: AppDispatch;
  readonly getState: () => RootState;
  readonly selfUserId: string;
  readonly createId?: () => string;
  readonly now?: () => Date;
}

interface Typist {
  readonly name: string;
  readonly timer: ReturnType<typeof setTimeout>;
}

type AckOutcome =
  | { readonly kind: 'ack'; readonly ack: IntentAck }
  | { readonly kind: 'timeout' }
  | { readonly kind: 'error' }
  | { readonly kind: 'superseded' };

const chatRoom = (channelId: string): Room => ({ kind: 'chat', id: channelId });

/**
 * Realtime part of the chat: the open channel's room, outgoing delivery (pending → ack → failed),
 * recovery after disconnects, typing indicators and the read position. Timelines and the outbox
 * live in Redux, while typing state is kept outside it so frequent changes do not re-render the
 * timeline.
 */
export function createChatRealtime({
  client,
  dispatch,
  getState,
  selfUserId,
  createId = () => crypto.randomUUID(),
  now = () => new Date(),
}: ChatRealtimeDeps): ChatRealtime {
  const chat = () => getState().chat;
  const typists = new Map<
    string,
    Map<string, { name: string; timer: ReturnType<typeof setTimeout> }>
  >();
  const typing = createObservableValue<TypingByChannel>(new Map());
  const typingSentAt = new Map<string, number>();
  const inFlight = new Map<string, (outcome: AckOutcome) => void>();
  const loadingLatest = new Set<string>();
  const needsCatchUp = new Set<string>();
  const catchingUp = new Set<string>();
  const catchUpAgain = new Set<string>();
  const readThrottles = new Map<string, LatestThrottle<number>>();
  const readSent = new Map<string, number>();
  /**
   * Outbox entries already attempted on this connection; they are resent only after a disconnect or
   * on user retry.
   */
  const attempted = new Set<string>();
  let isPumping = false;
  let pumpDone: Promise<void> = Promise.resolve();
  let channelsTimer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  let hasConnected = false;
  let disposed = false;
  const isDisposed = () => disposed;

  const fetchHistory = (args: ChatHistoryArgs): Promise<ChatMessagesPage> =>
    dispatch(
      chatApi.endpoints.getChatHistory.initiate(args, { forceRefetch: true, subscribe: false }),
    ).unwrap();

  const publishTyping = () => {
    const names = new Map<string, readonly string[]>();
    for (const [channelId, people] of typists) {
      if (people.size > 0)
        names.set(
          channelId,
          [...people.values()].map((person) => person.name),
        );
    }
    typing.set(names);
  };

  const forgetTypist = (channelId: string, userId: string) => {
    const people = typists.get(channelId);
    const person = people?.get(userId);
    if (people === undefined || person === undefined) return;
    clearTimeout(person.timer);
    people.delete(userId);
    if (people.size === 0) typists.delete(channelId);
    publishTyping();
  };

  const showTypist = (channelId: string, userId: string, name: string) => {
    if (userId === selfUserId) return;
    const people = typists.get(channelId) ?? new Map<string, Typist>();
    clearTimeout(people.get(userId)?.timer);
    const timer = setTimeout(() => {
      forgetTypist(channelId, userId);
    }, TYPING_TTL_MS);
    people.set(userId, { name, timer });
    typists.set(channelId, people);
    publishTyping();
  };

  const clearTypists = () => {
    for (const people of typists.values())
      for (const person of people.values()) clearTimeout(person.timer);
    typists.clear();
    publishTyping();
  };

  const scheduleChannelsRefetch = () => {
    channelsTimer ??= setTimeout(() => {
      channelsTimer = undefined;
      dispatch(api.util.invalidateTags(['Channels']));
    }, CHANNELS_REFETCH_COALESCE_MS);
  };

  const loadLatest = async (channelId: string) => {
    dispatch(timelineRequested(channelId));
    loadingLatest.add(channelId);
    try {
      const page = await fetchHistory({ channelId });
      if (isDisposed()) return;
      dispatch(
        historyLoaded({ channelId, direction: 'latest', items: page.items, hasMore: page.hasMore }),
      );
    } catch {
      if (!isDisposed()) dispatch(timelineFailed(channelId));
      return;
    } finally {
      loadingLatest.delete(channelId);
    }
    if (needsCatchUp.delete(channelId)) await catchUp(channelId);
  };

  const catchUpOnce = async (channelId: string) => {
    for (let pageIndex = 0; pageIndex < CATCH_UP_MAX_PAGES; pageIndex += 1) {
      const timeline = chat().timelines[channelId];
      if (isDisposed() || timeline?.status !== 'ready') return;
      const last = lastSeqOf(timeline);
      if (last === 0) {
        await loadLatest(channelId);
        return;
      }
      let page: ChatMessagesPage;
      try {
        page = await fetchHistory({ channelId, after: last });
      } catch {
        return;
      }
      if (isDisposed()) return;
      dispatch(
        historyLoaded({ channelId, direction: 'after', items: page.items, hasMore: page.hasMore }),
      );
      if (!page.hasMore) return;
    }
    await loadLatest(channelId);
  };

  const catchUp = async (channelId: string) => {
    if (catchingUp.has(channelId)) {
      catchUpAgain.add(channelId);
      return;
    }
    catchingUp.add(channelId);
    try {
      do {
        catchUpAgain.delete(channelId);
        await catchUpOnce(channelId);
      } while (catchUpAgain.has(channelId) && !isDisposed());
    } finally {
      catchingUp.delete(channelId);
    }
  };

  /**
   * Handles a stored message from the room or an ack: it is appended if it is next by `seq`,
   * otherwise the gap is fetched.
   */
  const acceptMessage = (message: ChatMessage) => {
    const timeline = chat().timelines[message.channelId];
    const last = timeline === undefined ? 0 : lastSeqOf(timeline);
    dispatch(messageReceived(message));
    if (timeline?.status === 'loading') needsCatchUp.add(message.channelId);
    else if (timeline?.status === 'ready' && message.seq > last + 1)
      void catchUp(message.channelId);
  };

  const waitForAck = (entry: OutboxEntry): Promise<AckOutcome> =>
    new Promise((resolve) => {
      const finish = (outcome: AckOutcome) => {
        clearTimeout(timer);
        if (inFlight.get(entry.clientMessageId) === finish) inFlight.delete(entry.clientMessageId);
        resolve(outcome);
      };
      const timer = setTimeout(() => {
        finish({ kind: 'timeout' });
      }, ACK_TIMEOUT_MS);
      inFlight.set(entry.clientMessageId, finish);
      client
        .sendChatMessage(entry.channelId, {
          clientMessageId: entry.clientMessageId,
          body: entry.body,
          mentions: [...entry.mentions],
          cardIds: [...entry.cardIds],
        })
        .then(
          (ack) => {
            finish({ kind: 'ack', ack });
          },
          () => {
            finish({ kind: 'error' });
          },
        );
    });

  const fail = (clientMessageId: string, error: string) => {
    dispatch(messageFailed({ clientMessageId, error }));
  };

  const settle = (clientMessageId: string, outcome: AckOutcome) => {
    switch (outcome.kind) {
      case 'superseded':
        return;
      case 'timeout':
      case 'error':
        fail(clientMessageId, NO_ANSWER_MESSAGE);
        return;
      case 'ack': {
        const { ack } = outcome;
        if (!ack.ok) {
          fail(clientMessageId, describeSendFailure(ack.error.code));
          return;
        }
        const stored = chatMessageSchema.safeParse(ack.data);
        if (stored.success) acceptMessage(stored.data);
        else fail(clientMessageId, MALFORMED_ANSWER_MESSAGE);
      }
    }
  };

  const attempt = async (clientMessageId: string) => {
    const entry = chat().outbox.find(
      (item) => item.clientMessageId === clientMessageId && item.status === 'pending',
    );
    if (isDisposed() || entry === undefined) return;
    if (!client.isConnected()) {
      fail(clientMessageId, OFFLINE_MESSAGE);
      return;
    }
    settle(clientMessageId, await waitForAck(entry));
  };

  const runPump = async () => {
    try {
      for (;;) {
        const next = chat().outbox.find(
          (entry) => entry.status === 'pending' && !attempted.has(entry.clientMessageId),
        );
        if (isDisposed() || next === undefined) return;
        attempted.add(next.clientMessageId);
        await attempt(next.clientMessageId);
      }
    } finally {
      isPumping = false;
    }
  };

  /** Sends unsent messages one at a time; concurrent calls share one pass. */
  const pump = (): Promise<void> => {
    if (!isPumping) {
      isPumping = true;
      pumpDone = runPump();
    }
    return pumpDone;
  };

  const recover = async (isReconnect: boolean) => {
    const open = chat().openChannelId;
    for (const finish of [...inFlight.values()]) finish({ kind: 'superseded' });
    attempted.clear();
    await pump();
    if (open !== null) {
      if (chat().timelines[open]?.status === 'loading') needsCatchUp.add(open);
      else await catchUp(open);
    }
    if (isReconnect) scheduleChannelsRefetch();
  };

  const onConnected = () => {
    const isReconnect = hasConnected;
    hasConnected = true;
    const open = chat().openChannelId;
    if (open !== null) client.joinRoom(chatRoom(open));
    void recover(isReconnect);
  };

  const handle = (message: RealtimeMessage) => {
    if (message.kind === 'connected') {
      onConnected();
      return;
    }
    if (message.kind === 'disconnected') {
      clearTypists();
      return;
    }
    switch (message.name) {
      case 'chat.message': {
        const { channelId, message: stored } = message.payload;
        forgetTypist(channelId, stored.authorId);
        acceptMessage(stored);
        return;
      }
      case 'chat.activity': {
        const { channelId, seq, isMention } = message.payload;
        if (chat().channels[channelId] === undefined) scheduleChannelsRefetch();
        dispatch(channelActivity({ channelId, seq, isMention }));
        return;
      }
      case 'chat.typing': {
        const { channelId, userId, displayName } = message.payload;
        showTypist(channelId, userId, displayName);
        return;
      }
      default:
        return;
    }
  };

  const sendReadPosition = async (channelId: string, seq: number) => {
    const previous = readSent.get(channelId) ?? 0;
    if (seq <= previous) return;
    readSent.set(channelId, seq);
    dispatch(readAcknowledged({ channelId, lastReadSeq: seq }));
    try {
      const result = await dispatch(
        chatApi.endpoints.markChannelRead.initiate({ channelId, seq }),
      ).unwrap();
      dispatch(readAcknowledged({ channelId, lastReadSeq: result.lastReadSeq }));
    } catch {
      readSent.set(channelId, previous);
    }
  };

  return {
    typing,
    start() {
      if (unsubscribe !== undefined) return;
      disposed = false;
      attempted.clear();
      unsubscribe = client.subscribe(handle);
      if (client.isConnected()) onConnected();
      else void pump();
    },
    dispose() {
      disposed = true;
      unsubscribe?.();
      unsubscribe = undefined;
      const open = chat().openChannelId;
      if (open !== null && client.isConnected()) client.leaveRoom(chatRoom(open));
      dispatch(channelClosed());
      clearTypists();
      clearTimeout(channelsTimer);
      channelsTimer = undefined;
      for (const throttle of readThrottles.values()) throttle.cancel();
      readThrottles.clear();
      for (const finish of [...inFlight.values()]) finish({ kind: 'superseded' });
    },
    openChannel(channelId) {
      const previous = chat().openChannelId;
      if (previous === channelId) return;
      if (previous !== null && client.isConnected()) client.leaveRoom(chatRoom(previous));
      dispatch(channelOpened(channelId));
      const channel = chat().channels[channelId];
      readSent.set(channelId, channel === undefined ? 0 : channel.lastSeq - channel.unread);
      if (client.isConnected()) client.joinRoom(chatRoom(channelId));
      const timeline = chat().timelines[channelId];
      if (timeline?.status === 'ready') void catchUp(channelId);
      else void loadLatest(channelId);
    },
    closeChannel() {
      const open = chat().openChannelId;
      if (open !== null && client.isConnected()) client.leaveRoom(chatRoom(open));
      dispatch(channelClosed());
    },
    reloadChannel(channelId) {
      void loadLatest(channelId);
    },
    loadOlder(channelId) {
      const timeline = chat().timelines[channelId];
      const first = timeline?.messages[0];
      if (timeline?.status !== 'ready' || !timeline.hasMoreBefore || timeline.isLoadingOlder)
        return;
      if (first === undefined) return;
      dispatch(olderRequested(channelId));
      void fetchHistory({ channelId, before: first.seq }).then(
        (page) => {
          if (!isDisposed()) {
            dispatch(
              historyLoaded({
                channelId,
                direction: 'before',
                items: page.items,
                hasMore: page.hasMore,
              }),
            );
          }
        },
        () => {
          if (!isDisposed()) dispatch(olderFailed(channelId));
        },
      );
    },
    send(channelId, draft) {
      const clientMessageId = createId();
      dispatch(
        messageQueued({
          clientMessageId,
          channelId,
          body: draft.body,
          mentions: [...draft.mentions],
          cardIds: [...draft.cardIds],
          createdAt: now().toISOString(),
          status: 'pending',
          errorMessage: null,
        }),
      );
      void pump();
    },
    retry(clientMessageId) {
      dispatch(messageRetrying(clientMessageId));
      attempted.delete(clientMessageId);
      void pump();
    },
    notifyTyping(channelId) {
      const at = now().getTime();
      const last = typingSentAt.get(channelId);
      if (!client.isConnected() || (last !== undefined && at - last < TYPING_SEND_INTERVAL_MS))
        return;
      typingSentAt.set(channelId, at);
      client.sendTyping(channelId);
    },
    markRead(channelId, seq) {
      if (seq <= (readSent.get(channelId) ?? 0)) return;
      let throttle = readThrottles.get(channelId);
      if (throttle === undefined) {
        throttle = createLatestThrottle<number>((latest) => {
          void sendReadPosition(channelId, latest);
        }, READ_THROTTLE_MS);
        readThrottles.set(channelId, throttle);
      }
      throttle.submit(seq);
    },
  };
}
