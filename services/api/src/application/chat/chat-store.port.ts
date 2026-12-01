import type { ChannelSummary } from '@omniboard/contracts';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';
import type { ChatMessage } from '../../domain/chat/chat-message.js';
import type { ChatMessageDraft } from '../../domain/chat/chat-message-draft.js';

export interface NewProjectChannel {
  readonly id: string;
  readonly organizationId: string;
  readonly projectId: string;
  readonly name: string;
}

export interface NewDirectChannel {
  readonly id: string;
  readonly organizationId: string;
  readonly directKey: string;
  readonly memberIds: readonly [string, string];
}

export interface NewChatMessage extends ChatMessageDraft {
  readonly id: string;
  readonly createdAt: Date;
}

/**
 * Which messages a page holds: the newest, those older than `before`, or those newer than `after`.
 */
export type HistoryWindow =
  | { readonly kind: 'latest' }
  | { readonly kind: 'before'; readonly seq: number }
  | { readonly kind: 'after'; readonly seq: number };

export interface HistoryPage {
  /** Ordered by ascending `seq`. */
  readonly items: readonly ChatMessage[];
  /** Whether more messages exist beyond the page in the requested direction. */
  readonly hasMore: boolean;
}

export interface AppendedMessage {
  readonly message: ChatMessage;
  /**
   * `false` when the author had already posted this `clientMessageId`; the stored message is
   * returned.
   */
  readonly isNew: boolean;
}

/** Storage for channels, messages and read positions; every list is bounded. */
export interface ChatStore {
  findChannel(channelId: string): Promise<ChatChannel | null>;
  countProjectChannels(projectId: string): Promise<number>;
  /** Throws `ChannelNameTakenError` when the project already has a channel with this name. */
  insertProjectChannel(channel: NewProjectChannel): Promise<ChatChannel>;
  /** Returns the direct channel of the pair, creating it with its two members if none exists. */
  openDirectChannel(channel: NewDirectChannel): Promise<ChatChannel>;
  /** The channel as `userId` sees it, or `null` if it does not exist. */
  summarizeChannel(channelId: string, userId: string): Promise<ChannelSummary | null>;
  summarizeProjectChannels(projectId: string, userId: string): Promise<readonly ChannelSummary[]>;
  summarizeDirectChannels(userId: string): Promise<readonly ChannelSummary[]>;
  findMessageByClientId(authorId: string, clientMessageId: string): Promise<ChatMessage | null>;
  /**
   * Atomically assigns the next channel position, stores the message with its mentions and moves
   * the author's read position to it. A resend of a stored `clientMessageId` stores nothing and
   * returns the stored message.
   */
  appendMessage(message: NewChatMessage): Promise<AppendedMessage>;
  readHistory(channelId: string, window: HistoryWindow, limit: number): Promise<HistoryPage>;
  /**
   * Moves the read position of `userId` forward to `seq` (never back) and returns the resulting
   * position.
   */
  advanceReadPosition(channelId: string, userId: string, seq: number): Promise<number>;
}

export const CHAT_STORE = Symbol('CHAT_STORE');
