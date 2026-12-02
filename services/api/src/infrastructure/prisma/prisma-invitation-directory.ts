import { Inject, Injectable } from '@nestjs/common';
import type { Invitation } from '@omniboard/contracts';
import type { InvitationDirectory } from '../../application/invitations/invitation-directory.port.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

/** Maximum number of open invitations returned in an organization's listing. */
const INVITATION_LIST_LIMIT = 500;

@Injectable()
export class PrismaInvitationDirectory implements InvitationDirectory {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async listPending(organizationId: string, now: Date): Promise<readonly Invitation[]> {
    const rows = await this.client.invitation.findMany({
      where: { organizationId, expiresAt: { gt: now } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: INVITATION_LIST_LIMIT,
      select: {
        id: true,
        email: true,
        role: true,
        customRoleId: true,
        createdAt: true,
        expiresAt: true,
      },
    });
    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    }));
  }
}
