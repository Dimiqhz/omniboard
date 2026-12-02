import type { ProjectRepository } from '../../application/kanban-unit-of-work.port.js';
import type { Project } from '../../domain/project/project.js';
import type { Prisma } from './generated/client.js';

export class PrismaProjectRepository implements ProjectRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async existsByKey(organizationId: string, key: string): Promise<boolean> {
    const count = await this.db.project.count({ where: { organizationId, key } });
    return count > 0;
  }

  async insert(project: Project): Promise<void> {
    await this.db.project.create({
      data: {
        id: project.id,
        organizationId: project.organizationId,
        key: project.key,
        name: project.name,
      },
    });
  }
}
