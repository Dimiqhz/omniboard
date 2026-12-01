import { Inject, Injectable } from '@nestjs/common';
import {
  type ChannelSummary,
  DIRECT_CHANNELS_MAX,
  PROJECT_CHANNELS_MAX,
} from '@omniboard/contracts';
import type {
  AppendedMessage,
  ChatStore,
  HistoryPage,
  HistoryWindow,
  NewChatMessage,
  NewDirectChannel,
  NewProjectChannel,
} from '../../application/chat/chat-store.port.js';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';
import type { ChatMessage } from '../../domain/chat/chat-message.js';
import { ChannelNameTakenError } from '../../domain/errors/channel-name-taken.error.js';
import { Prisma, type PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { advanceReadPosition, countUnreadMentions } from './prisma-chat-read-position.js';
import { seqOf, toChannel, toMessage } from './prisma-chat-rows.js';
import { translatePrismaError } from './prisma-error.js';

const UNIQUE_CONSTRAINT_FAILED = 'P2002';
const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;
const MENTIONS = { select: { userId: true } } as const;

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_CONSTRAINT_FAILED
  );
}

function summaryFields(userId: string) {
  return {
    id: true,
    kind: true,
    projectId: true,
    name: true,
    lastSeq: true,
    readCursors: { where: { userId }, select: { lastReadSeq: true } },
    members: {
      where: { userId: { not: userId } },
      select: { user: { select: { id: true, displayName: true } } },
    },
  } satisfies Prisma.ChatChannelSelect;
}

type SummaryRow = Prisma.ChatChannelGetPayload<{ select: ReturnType<typeof summaryFields> }>;

@Injectable()
export class PrismaChatStore implements ChatStore {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async findChannel(channelId: string): Promise<ChatChannel | null> {
    const row = await this.client.chatChannel.findUnique({ where: { id: channelId } });
    return row === null ? null : toChannel(row);
  }

  countProjectChannels(projectId: string): Promise<number> {
    return this.client.chatChannel.count({ where: { projectId } });
  }

  async insertProjectChannel(channel: NewProjectChannel): Promise<ChatChannel> {
    try {
      const row = await this.client.chatChannel.create({ data: { ...channel, kind: 'project' } });
      return toChannel(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ChannelNameTakenError('The project has a channel with this name.', {
          cause: error,
        });
      }
      throw translatePrismaError(error);
    }
  }

  async openDirectChannel(channel: NewDirectChannel): Promise<ChatChannel> {
    const existing = await this.findDirect(channel.directKey);
    if (existing !== null) return existing;
    try {
      const row = await this.client.chatChannel.create({
        data: {
          id: channel.id,
          organizationId: channel.organizationId,
          kind: 'direct',
          directKey: channel.directKey,
          members: { create: channel.memberIds.map((userId) => ({ userId })) },
        },
      });
      return toChannel(row);
    } catch (error) {
      const winner = isUniqueViolation(error) ? await this.findDirect(channel.directKey) : null;
      if (winner !== null) return winner;
      throw translatePrismaError(error);
    }
  }

  async summarizeChannel(channelId: string, userId: string): Promise<ChannelSummary | null> {
    const row = await this.client.chatChannel.findUnique({
      where: { id: channelId },
      select: summaryFields(userId),
    });
    if (row === null) return null;
    const [summary] = await this.summaries([row], userId);
    return summary ?? null;
  }

  async summarizeProjectChannels(
    projectId: string,
    userId: string,
  ): Promise<readonly ChannelSummary[]> {
    const rows = await this.client.chatChannel.findMany({
      where: { projectId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: PROJECT_CHANNELS_MAX,
      select: summaryFields(userId),
    });
    return this.summaries(rows, userId);
  }

  /**
   * Includes only pairs the user is in, and only while the user still belongs to the channel's
   * organization.
   */
  async summarizeDirectChannels(userId: string): Promise<readonly ChannelSummary[]> {
    const rows = await this.client.chatChannel.findMany({
      where: {
        kind: 'direct',
        members: { some: { userId } },
        organization: { memberships: { some: { userId } } },
      },
      orderBy: { id: 'asc' },
      take: DIRECT_CHANNELS_MAX,
      select: summaryFields(userId),
    });
    const summaries = await this.summaries(rows, userId);
    return [...summaries].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }

  async findMessageByClientId(
    authorId: string,
    clientMessageId: string,
  ): Promise<ChatMessage | null> {
    const row = await this.client.chatMessage.findUnique({
      where: { authorId_clientMessageId: { authorId, clientMessageId } },
      include: { mentions: MENTIONS },
    });
    return row === null ? null : toMessage(row);
  }

  async appendMessage(message: NewChatMessage): Promise<AppendedMessage> {
    try {
      const stored = await this.client.$transaction((tx) => this.appendInTransaction(tx, message), {
        maxWait: TRANSACTION_MAX_WAIT_MS,
        timeout: TRANSACTION_TIMEOUT_MS,
      });
      return { message: stored, isNew: true };
    } catch (error) {
      const stored = isUniqueViolation(error)
        ? await this.findMessageByClientId(message.authorId, message.clientMessageId)
        : null;
      if (stored !== null) return { message: stored, isNew: false };
      throw translatePrismaError(error);
    }
  }

  async readHistory(channelId: string, window: HistoryWindow, limit: number): Promise<HistoryPage> {
    const isForward = window.kind === 'after';
    const rows = await this.client.chatMessage.findMany({
      where: {
        channelId,
        ...(window.kind === 'before' ? { seq: { lt: BigInt(window.seq) } } : {}),
        ...(window.kind === 'after' ? { seq: { gt: BigInt(window.seq) } } : {}),
      },
      orderBy: { seq: isForward ? 'asc' : 'desc' },
      take: limit + 1,
      include: { mentions: MENTIONS },
    });
    const page = rows.slice(0, limit).map(toMessage);
    return { items: isForward ? page : page.reverse(), hasMore: rows.length > limit };
  }

  advanceReadPosition(channelId: string, userId: string, seq: number): Promise<number> {
    return advanceReadPosition(this.client, channelId, userId, seq).catch((error: unknown) => {
      throw translatePrismaError(error);
    });
  }

  /**
   * The increment locks the channel row until the transaction ends, so concurrent senders get
   * distinct positions and a rollback leaves no gap.
   */
  private async appendInTransaction(
    tx: Prisma.TransactionClient,
    message: NewChatMessage,
  ): Promise<ChatMessage> {
    const { lastSeq } = await tx.chatChannel.update({
      where: { id: message.channelId },
      data: { lastSeq: { increment: 1 } },
      select: { lastSeq: true },
    });
    const row = await tx.chatMessage.create({
      data: {
        id: message.id,
        channelId: message.channelId,
        seq: lastSeq,
        authorId: message.authorId,
        clientMessageId: message.clientMessageId,
        body: message.body,
        cardIds: [...message.cardIds],
        createdAt: message.createdAt,
        mentions: {
          create: message.mentions.map((userId) => ({
            userId,
            channelId: message.channelId,
            seq: lastSeq,
          })),
        },
      },
      include: { mentions: MENTIONS },
    });
    await advanceReadPosition(tx, message.channelId, message.authorId, seqOf(lastSeq));
    return toMessage(row);
  }

  private async findDirect(directKey: string): Promise<ChatChannel | null> {
    const row = await this.client.chatChannel.findUnique({ where: { directKey } });
    return row === null ? null : toChannel(row);
  }

  private async summaries(
    rows: readonly SummaryRow[],
    userId: string,
  ): Promise<readonly ChannelSummary[]> {
    const mentionCounts = await countUnreadMentions(
      this.client,
      userId,
      rows.map((row) => row.id),
    );
    return rows.map((row) => {
      const lastSeq = seqOf(row.lastSeq);
      const lastReadSeq = seqOf(row.readCursors[0]?.lastReadSeq ?? 0n);
      const peer = row.members[0]?.user ?? null;
      return {
        id: row.id,
        kind: row.kind,
        projectId: row.projectId,
        name: row.name ?? peer?.displayName ?? '',
        peerUserId: peer?.id ?? null,
        lastSeq,
        unread: Math.max(0, lastSeq - lastReadSeq),
        mentionCount: mentionCounts.get(row.id) ?? 0,
      };
    });
  }
}
