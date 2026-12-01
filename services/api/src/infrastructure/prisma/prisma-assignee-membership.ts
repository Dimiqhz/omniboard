import { Inject, Injectable } from '@nestjs/common';
import type { AssigneeMembership } from '../../application/cards/assignee-membership.port.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

@Injectable()
export class PrismaAssigneeMembership implements AssigneeMembership {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async isMemberOfBoardOrganization(boardId: string, userId: string): Promise<boolean> {
    const membership = await this.client.membership.findFirst({
      where: {
        userId,
        organization: {
          projects: { some: { boards: { some: { id: boardId, archivedAt: null } } } },
        },
      },
      select: { userId: true },
    });
    return membership !== null;
  }
}
