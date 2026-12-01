import type { ChannelSummary } from '@omniboard/contracts';
import type {
  AppendedMessage,
  ChatStore,
  HistoryPage,
  HistoryWindow,
  NewChatMessage,
  NewDirectChannel,
  NewProjectChannel,
} from '../chat/chat-store.port.js';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';
import type { ChatMessage } from '../../domain/chat/chat-message.js';
import { ChannelNameTakenError } from '../../domain/errors/channel-name-taken.error.js';

type MutableChannel = { -readonly [Key in keyof ChatChannel]: ChatChannel[Key] };

/** In-memory chat store with the same rules as the SQL store, without the transaction. */
export class InMemoryChatStore implements ChatStore {
  readonly channels = new Map<string, MutableChannel>();
  readonly messages: ChatMessage[] = [];
  readonly readPositions = new Map<string, number>();
  readonly directMembers = new Map<string, readonly string[]>();
  readonly directKeys = new Map<string, string>();
  /** Display names of people, used to name direct channels. */
  readonly displayNames = new Map<string, string>();
  /**
   * Makes `appendMessage` fail after the position is taken, like a database error; nothing is kept.
   */
  failAppend = false;

  findChannel(channelId: string): Promise<ChatChannel | null> {
    return Promise.resolve(this.channels.get(channelId) ?? null);
  }

  countProjectChannels(projectId: string): Promise<number> {
    return Promise.resolve(
      [...this.channels.values()].filter((c) => c.projectId === projectId).length,
    );
  }

  insertProjectChannel(channel: NewProjectChannel): Promise<ChatChannel> {
    const taken = [...this.channels.values()].some(
      (c) => c.projectId === channel.projectId && c.name === channel.name,
    );
    if (taken) return Promise.reject(new ChannelNameTakenError('The name is taken.'));
    const created: MutableChannel = { ...channel, kind: 'project', lastSeq: 0 };
    this.channels.set(channel.id, created);
    return Promise.resolve(created);
  }

  openDirectChannel(channel: NewDirectChannel): Promise<ChatChannel> {
    const existingId = this.directKeys.get(channel.directKey);
    const existing = existingId === undefined ? undefined : this.channels.get(existingId);
    if (existing !== undefined) return Promise.resolve(existing);
    const created: MutableChannel = {
      id: channel.id,
      organizationId: channel.organizationId,
      projectId: null,
      kind: 'direct',
      name: null,
      lastSeq: 0,
    };
    this.channels.set(channel.id, created);
    this.directKeys.set(channel.directKey, channel.id);
    this.directMembers.set(channel.id, channel.memberIds);
    return Promise.resolve(created);
  }

  summarizeChannel(channelId: string, userId: string): Promise<ChannelSummary | null> {
    const channel = this.channels.get(channelId);
    return Promise.resolve(channel === undefined ? null : this.summaryOf(channel, userId));
  }

  summarizeProjectChannels(projectId: string, userId: string): Promise<readonly ChannelSummary[]> {
    return Promise.resolve(
      [...this.channels.values()]
        .filter((channel) => channel.projectId === projectId)
        .map((channel) => this.summaryOf(channel, userId)),
    );
  }

  summarizeDirectChannels(userId: string): Promise<readonly ChannelSummary[]> {
    return Promise.resolve(
      [...this.channels.values()]
        .filter((channel) => this.directMembers.get(channel.id)?.includes(userId) === true)
        .map((channel) => this.summaryOf(channel, userId)),
    );
  }

  findMessageByClientId(authorId: string, clientMessageId: string): Promise<ChatMessage | null> {
    return Promise.resolve(
      this.messages.find((m) => m.authorId === authorId && m.clientMessageId === clientMessageId) ??
        null,
    );
  }

  appendMessage(message: NewChatMessage): Promise<AppendedMessage> {
    const stored = this.messages.find(
      (m) => m.authorId === message.authorId && m.clientMessageId === message.clientMessageId,
    );
    if (stored !== undefined) return Promise.resolve({ message: stored, isNew: false });
    const channel = this.channels.get(message.channelId);
    if (channel === undefined || this.failAppend) {
      return Promise.reject(new Error('append failed'));
    }
    channel.lastSeq += 1;
    const appended: ChatMessage = { ...message, seq: channel.lastSeq };
    this.messages.push(appended);
    this.readPositions.set(`${channel.id}:${message.authorId}`, appended.seq);
    return Promise.resolve({ message: appended, isNew: true });
  }

  readHistory(channelId: string, window: HistoryWindow, limit: number): Promise<HistoryPage> {
    const all = this.messages
      .filter((m) => m.channelId === channelId)
      .sort((a, b) => a.seq - b.seq);
    const inWindow =
      window.kind === 'before'
        ? all.filter((m) => m.seq < window.seq)
        : window.kind === 'after'
          ? all.filter((m) => m.seq > window.seq)
          : all;
    const items = window.kind === 'after' ? inWindow.slice(0, limit) : inWindow.slice(-limit);
    return Promise.resolve({ items, hasMore: inWindow.length > limit });
  }

  advanceReadPosition(channelId: string, userId: string, seq: number): Promise<number> {
    const key = `${channelId}:${userId}`;
    const position = Math.max(this.readPositions.get(key) ?? 0, seq);
    this.readPositions.set(key, position);
    return Promise.resolve(position);
  }

  private summaryOf(channel: ChatChannel, userId: string): ChannelSummary {
    const members = this.directMembers.get(channel.id);
    const peerId = members?.find((id) => id !== userId) ?? null;
    const readSeq = this.readPositions.get(`${channel.id}:${userId}`) ?? 0;
    const mentionCount = this.messages.filter(
      (m) => m.channelId === channel.id && m.seq > readSeq && m.mentions.includes(userId),
    ).length;
    return {
      id: channel.id,
      kind: channel.kind,
      projectId: channel.projectId,
      name: channel.name ?? this.displayNames.get(peerId ?? '') ?? 'Собеседник',
      peerUserId: peerId,
      lastSeq: channel.lastSeq,
      unread: channel.lastSeq - readSeq,
      mentionCount,
    };
  }
}
