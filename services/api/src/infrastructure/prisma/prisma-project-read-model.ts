import { Inject, Injectable } from '@nestjs/common';
import {
  PROJECT_BOARDS_MAX,
  PROJECT_MEMBERS_MAX,
  PROJECTS_MAX,
  type ProjectMember,
  type ProjectSummary,
} from '@omniboard/contracts';
import type { ProjectReadModel } from '../../application/projects/project-read-model.port.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

@Injectable()
export class PrismaProjectReadModel implements ProjectReadModel {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  /** Loads projects with nested boards in one query, bounding each level. */
  async listForUser(userId: string): Promise<readonly ProjectSummary[]> {
    const rows = await this.client.project.findMany({
      where: { organization: { memberships: { some: { userId } } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: PROJECTS_MAX,
      select: {
        id: true,
        organizationId: true,
        key: true,
        name: true,
        boards: {
          where: { archivedAt: null },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: PROJECT_BOARDS_MAX,
          select: { id: true, name: true },
        },
      },
    });
    return rows;
  }

  /** Selects only the three exposed fields; the email is never read from the database. */
  async listMembers(projectId: string): Promise<readonly ProjectMember[]> {
    const rows = await this.client.membership.findMany({
      where: { organization: { projects: { some: { id: projectId } } } },
      orderBy: [{ user: { displayName: 'asc' } }, { userId: 'asc' }],
      take: PROJECT_MEMBERS_MAX,
      select: { userId: true, role: true, user: { select: { displayName: true } } },
    });
    return rows.map((row) => ({
      id: row.userId,
      displayName: row.user.displayName,
      role: row.role,
    }));
  }
}
