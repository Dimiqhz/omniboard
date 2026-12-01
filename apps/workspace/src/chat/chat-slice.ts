import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { ChannelSummary, ChatMessage } from '@omniboard/contracts';
import {
  EMPTY_TIMELINE,
  lastSeqOf,
  mergeMessages,
  unreadAfter,
  type ChatState,
  type OutboxEntry,
} from './chat-state';

const initialState: ChatState = {
  channels: {},
  timelines: {},
  outbox: [],
  openChannelId: null,
  dividerAfterSeq: {},
};

export type HistoryDirection = 'latest' | 'before' | 'after';

export interface HistoryLoaded {
  readonly channelId: string;
  readonly direction: HistoryDirection;
  readonly items: readonly ChatMessage[];
  readonly hasMore: boolean;
}

function withoutDelivered(
  outbox: readonly OutboxEntry[],
  messages: readonly ChatMessage[],
): OutboxEntry[] {
  const delivered = new Set(messages.map((message) => message.clientMessageId));
  return outbox.filter((entry) => !delivered.has(entry.clientMessageId));
}

export const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    channelsLoaded: (state, action: PayloadAction<readonly ChannelSummary[]>) => {
      for (const channel of action.payload) state.channels[channel.id] = channel;
    },
    channelOpened: (state, action: PayloadAction<string>) => {
      const channelId = action.payload;
      state.openChannelId = channelId;
      const channel = state.channels[channelId];
      if (channel !== undefined && channel.unread > 0) {
        state.dividerAfterSeq[channelId] = channel.lastSeq - channel.unread;
      } else {
        state.dividerAfterSeq[channelId] = null;
      }
    },
    channelClosed: (state) => {
      state.openChannelId = null;
    },
    /**
     * Signals a message in a channel: increments the badge of an unopened channel, while the open
     * one receives the message itself.
     */
    channelActivity: (
      state,
      action: PayloadAction<{ channelId: string; seq: number; isMention: boolean }>,
    ) => {
      const { channelId, seq, isMention } = action.payload;
      const channel = state.channels[channelId];
      if (channel === undefined || seq <= channel.lastSeq || channelId === state.openChannelId) {
        return;
      }
      channel.unread += seq - channel.lastSeq;
      channel.lastSeq = seq;
      if (isMention) channel.mentionCount += 1;
    },
    /** Read position acknowledged or sent by the client; the unread count only decreases. */
    readAcknowledged: (
      state,
      action: PayloadAction<{ channelId: string; lastReadSeq: number }>,
    ) => {
      const { channelId, lastReadSeq } = action.payload;
      const channel = state.channels[channelId];
      if (channel === undefined) return;
      const unread = unreadAfter(channel, lastReadSeq);
      if (unread >= channel.unread) return;
      channel.unread = unread;
      if (unread === 0) channel.mentionCount = 0;
    },
    timelineRequested: (state, action: PayloadAction<string>) => {
      const timeline = state.timelines[action.payload];
      state.timelines[action.payload] =
        timeline === undefined ? EMPTY_TIMELINE : { ...timeline, status: 'loading' };
    },
    timelineFailed: (state, action: PayloadAction<string>) => {
      const timeline = state.timelines[action.payload];
      if (timeline !== undefined)
        state.timelines[action.payload] = { ...timeline, status: 'failed' };
    },
    olderRequested: (state, action: PayloadAction<string>) => {
      const timeline = state.timelines[action.payload];
      if (timeline !== undefined) timeline.isLoadingOlder = true;
    },
    olderFailed: (state, action: PayloadAction<string>) => {
      const timeline = state.timelines[action.payload];
      if (timeline !== undefined) timeline.isLoadingOlder = false;
    },
    historyLoaded: (state, action: PayloadAction<HistoryLoaded>) => {
      const { channelId, direction, items, hasMore } = action.payload;
      const timeline = state.timelines[channelId] ?? EMPTY_TIMELINE;
      const messages =
        direction === 'latest' ? [...items] : mergeMessages(timeline.messages, items);
      state.timelines[channelId] = {
        status: 'ready',
        messages,
        hasMoreBefore: direction === 'after' ? timeline.hasMoreBefore : hasMore,
        isLoadingOlder: false,
      };
      state.outbox = withoutDelivered(state.outbox, items);
      const channel = state.channels[channelId];
      const last = messages.at(-1)?.seq ?? 0;
      if (channel !== undefined && last > channel.lastSeq) channel.lastSeq = last;
    },
    /**
     * A stored message from an ack or the room. It is appended only if it is exactly next by `seq`
     * (gaps are fetched, repeats ignored) and is always removed from the outbox.
     */
    messageReceived: (state, action: PayloadAction<ChatMessage>) => {
      const message = action.payload;
      state.outbox = withoutDelivered(state.outbox, [message]);
      const timeline = state.timelines[message.channelId];
      if (timeline === undefined || timeline.status !== 'ready') return;
      if (message.seq !== lastSeqOf(timeline) + 1) return;
      timeline.messages = [...timeline.messages, message];
      const channel = state.channels[message.channelId];
      if (channel !== undefined && message.seq > channel.lastSeq) channel.lastSeq = message.seq;
    },
    messageQueued: (state, action: PayloadAction<OutboxEntry>) => {
      state.outbox.push(action.payload);
    },
    messageFailed: (state, action: PayloadAction<{ clientMessageId: string; error: string }>) => {
      const entry = state.outbox.find(
        (item) => item.clientMessageId === action.payload.clientMessageId,
      );
      if (entry === undefined) return;
      entry.status = 'failed';
      entry.errorMessage = action.payload.error;
    },
    messageRetrying: (state, action: PayloadAction<string>) => {
      const entry = state.outbox.find((item) => item.clientMessageId === action.payload);
      if (entry === undefined) return;
      entry.status = 'pending';
      entry.errorMessage = null;
    },
  },
});

export const {
  channelsLoaded,
  channelOpened,
  channelClosed,
  channelActivity,
  readAcknowledged,
  timelineRequested,
  timelineFailed,
  olderRequested,
  olderFailed,
  historyLoaded,
  messageReceived,
  messageQueued,
  messageFailed,
  messageRetrying,
} = chatSlice.actions;
