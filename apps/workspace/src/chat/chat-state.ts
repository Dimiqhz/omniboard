import type { ChannelSummary, ChatMessage } from '@omniboard/contracts';

/** A message not yet acknowledged by the server, shown in the timeline after stored ones. */

/** A message not yet acknowledged by the server, shown in the timeline after stored ones. */
export interface OutboxEntry {
  readonly clientMessageId: string;
  readonly channelId: string;
  readonly body: string;
  readonly mentions: string[];
  readonly cardIds: string[];
  readonly createdAt: string;
  /**
   * `pending` awaits the server response; `failed` means rejected or timed out and awaits a manual
   * retry.
   */
  readonly status: 'pending' | 'failed';
  readonly errorMessage: string | null;
}

export type TimelineStatus = 'loading' | 'ready' | 'failed';

/** A channel timeline: a gapless, contiguous range of history in ascending `seq` order. */
export interface Timeline {
  readonly status: TimelineStatus;
  readonly messages: ChatMessage[];
  /** Whether there are messages older than the first loaded one. */
  readonly hasMoreBefore: boolean;
  readonly isLoadingOlder: boolean;
}

export interface ChatState {
  readonly channels: Readonly<Record<string, ChannelSummary>>;
  readonly timelines: Readonly<Record<string, Timeline>>;
  readonly outbox: OutboxEntry[];
  readonly openChannelId: string | null;
  /**
   * Messages in the open channel with `seq` above this value were unread when it was opened; null
   * if there were none.
   */
  readonly dividerAfterSeq: Readonly<Record<string, number | null>>;
}

export const EMPTY_TIMELINE: Timeline = {
  status: 'loading',
  messages: [],
  hasMoreBefore: false,
  isLoadingOlder: false,
};

/** Returns the last `seq` of a timeline, or 0 if it is empty. */
export function lastSeqOf(timeline: Timeline): number {
  return timeline.messages.at(-1)?.seq ?? 0;
}

/** Merges messages by `seq`, dropping duplicates and sorting in ascending order. */
export function mergeMessages(
  existing: readonly ChatMessage[],
  incoming: readonly ChatMessage[],
): ChatMessage[] {
  const bySeq = new Map<number, ChatMessage>();
  for (const message of existing) bySeq.set(message.seq, message);
  for (const message of incoming) bySeq.set(message.seq, message);
  return [...bySeq.values()].sort((first, second) => first.seq - second.seq);
}

/** Returns the number of unread messages in a channel for a reader at `lastReadSeq`. */
export function unreadAfter(channel: ChannelSummary, lastReadSeq: number): number {
  return Math.max(0, channel.lastSeq - lastReadSeq);
}
