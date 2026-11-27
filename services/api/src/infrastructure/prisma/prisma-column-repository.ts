import type { ColumnRepository } from '../../application/kanban-unit-of-work.port.js';
import { type Column, MAX_COLUMNS_PER_BOARD } from '../../domain/column/column.js';
import type { Prisma } from './generated/client.js';
import { toColumn } from './prisma-row-mappers.js';

export class PrismaColumnRepository implements ColumnRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async lockForUpdate(columnIds: readonly string[]): Promise<void> {
    await this.db.$queryRaw`
      SELECT id FROM columns
      WHERE id = ANY(${[...columnIds]}::uuid[]) AND archived_at IS NULL
      ORDER BY id
      FOR UPDATE`;
  }

  async findById(boardId: string, columnId: string): Promise<Column | null> {
    const row = await this.db.column.findFirst({
      where: { id: columnId, boardId, archivedAt: null },
    });
    return row === null ? null : toColumn(row);
  }

  async listByBoard(boardId: string): Promise<readonly Column[]> {
    const rows = await this.db.column.findMany({
      where: { boardId, archivedAt: null },
      orderBy: { rank: 'asc' },
      take: MAX_COLUMNS_PER_BOARD,
    });
    return rows.map(toColumn);
  }

  async insert(column: Column): Promise<void> {
    await this.db.column.create({
      data: {
        id: column.id,
        boardId: column.boardId,
        name: column.name,
        wipLimit: column.wipLimit,
        rank: column.rank,
      },
    });
  }

  async update(column: Column): Promise<void> {
    await this.db.column.update({
      where: { id: column.id, boardId: column.boardId, archivedAt: null },
      data: { name: column.name, wipLimit: column.wipLimit, rank: column.rank },
    });
  }

  async archive(boardId: string, columnId: string, archivedAt: Date): Promise<void> {
    await this.db.column.updateMany({
      where: { id: columnId, boardId, archivedAt: null },
      data: { archivedAt },
    });
  }
}
