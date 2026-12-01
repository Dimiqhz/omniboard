import type { ChatChannel } from '../../domain/chat/chat-channel.js';
import type { ChatMessage } from '../../domain/chat/chat-message.js';

/**
 * Converts a chat BIGINT message counter to a number; a value beyond 2^53 indicates a corrupted
 * row.
 */
export function seqOf(value: bigint): number {
  const seq = Number(value);
  if (!Number.isSafeInteger(seq)) throw new RangeError('A chat position is out of the safe range.');
  return seq;
}

export interface ChannelRow {
  readonly id: string;
  readonly organizationId: string;
  readonly projectId: string | null;
  readonly kind: 'project' | 'direct';
  readonly name: string | null;
  readonly lastSeq: bigint;
}

export function toChannel(row: ChannelRow): ChatChannel {
  return {
    id: row.id,
    organizationId: row.organizationId,
    projectId: row.projectId,
    kind: row.kind,
    name: row.name,
    lastSeq: seqOf(row.lastSeq),
  };
}

export interface MessageRow {
  readonly id: string;
  readonly channelId: string;
  readonly seq: bigint;
  readonly authorId: string;
  readonly clientMessageId: string;
  readonly body: string;
  readonly cardIds: readonly string[];
  readonly createdAt: Date;
  readonly mentions: readonly { readonly userId: string }[];
}

/** Mentions are ordered by id, so a message reads the same however it is fetched. */
export function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    channelId: row.channelId,
    seq: seqOf(row.seq),
    authorId: row.authorId,
    clientMessageId: row.clientMessageId,
    body: row.body,
    mentions: row.mentions.map((mention) => mention.userId).sort(),
    cardIds: [...row.cardIds],
    createdAt: row.createdAt,
  };
}
