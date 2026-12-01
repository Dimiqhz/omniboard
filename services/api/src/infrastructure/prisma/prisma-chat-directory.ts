import { Inject, Injectable } from '@nestjs/common';
import { PROJECT_MEMBERS_MAX } from '@omniboard/contracts';
import type {
  ChatDirectory,
  SharedOrganization,
} from '../../application/chat/chat-directory.port.js';
import type { ChatChannel } from '../../domain/chat/chat-channel.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

const CHANNEL_ACTIVITY_RECIPIENTS_MAX = PROJECT_MEMBERS_MAX;

@Injectable()
export class PrismaChatDirectory implements ChatDirectory {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async findProjectOrganizationId(projectId: string): Promise<string | null> {
    const project = await this.client.project.findUnique({
      where: { id: projectId },
      select: { organizationId: true },
    });
    return project?.organizationId ?? null;
  }

  async findSharedOrganization(userId: string, peerId: string): Promise<SharedOrganization | null> {
    const membership = await this.client.membership.findFirst({
      where: { userId, organization: { memberships: { some: { userId: peerId } } } },
      orderBy: { organizationId: 'asc' },
      select: { organizationId: true, role: true },
    });
    return membership;
  }

  async filterChannelMembers(
    channel: ChatChannel,
    userIds: readonly string[],
  ): Promise<readonly string[]> {
    if (channel.kind === 'direct') {
      const rows = await this.client.chatChannelMember.findMany({
        where: { channelId: channel.id, userId: { in: [...userIds] } },
        select: { userId: true },
      });
      return rows.map((row) => row.userId);
    }
    const rows = await this.client.membership.findMany({
      where: { organizationId: channel.organizationId, userId: { in: [...userIds] } },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }

  async filterLinkableCards(
    channel: ChatChannel,
    cardIds: readonly string[],
  ): Promise<readonly string[]> {
    const rows = await this.client.card.findMany({
      where: {
        id: { in: [...cardIds] },
        archivedAt: null,
        board: {
          archivedAt: null,
          project:
            channel.projectId === null
              ? { organizationId: channel.organizationId }
              : { id: channel.projectId },
        },
      },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async listChannelMemberIds(channel: ChatChannel): Promise<readonly string[]> {
    if (channel.kind === 'direct') {
      const rows = await this.client.chatChannelMember.findMany({
        where: { channelId: channel.id },
        select: { userId: true },
      });
      return rows.map((row) => row.userId);
    }
    const rows = await this.client.membership.findMany({
      where: { organizationId: channel.organizationId },
      orderBy: { userId: 'asc' },
      take: CHANNEL_ACTIVITY_RECIPIENTS_MAX,
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }
}
