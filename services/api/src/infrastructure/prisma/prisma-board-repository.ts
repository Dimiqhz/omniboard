import type { Board } from '../../domain/board/board.js';
import type { BoardRepository } from '../../application/kanban-unit-of-work.port.js';
import type { Prisma } from './generated/client.js';
import { toBoard } from './prisma-row-mappers.js';

export class PrismaBoardRepository implements BoardRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async projectExists(projectId: string): Promise<boolean> {
    return (await this.db.project.count({ where: { id: projectId } })) > 0;
  }

  async findById(boardId: string): Promise<Board | null> {
    const row = await this.db.board.findFirst({ where: { id: boardId, archivedAt: null } });
    return row === null ? null : toBoard(row);
  }

  async findByIdForUpdate(boardId: string): Promise<Board | null> {
    await this.db.$queryRaw`
      SELECT id FROM boards WHERE id = ${boardId}::uuid AND archived_at IS NULL FOR UPDATE`;
    return this.findById(boardId);
  }

  async insert(board: Board): Promise<void> {
    await this.db.board.create({
      data: {
        id: board.id,
        projectId: board.projectId,
        name: board.name,
        createdAt: board.createdAt,
        updatedAt: board.updatedAt,
      },
    });
  }

  async update(board: Board): Promise<void> {
    await this.db.board.update({
      where: { id: board.id, archivedAt: null },
      data: { name: board.name, updatedAt: board.updatedAt },
    });
  }

  async archive(boardId: string, archivedAt: Date): Promise<void> {
    const where = { boardId, archivedAt: null };
    await this.db.card.updateMany({ where, data: { archivedAt } });
    await this.db.column.updateMany({ where, data: { archivedAt } });
    await this.db.board.updateMany({
      where: { id: boardId, archivedAt: null },
      data: { archivedAt },
    });
  }
}
