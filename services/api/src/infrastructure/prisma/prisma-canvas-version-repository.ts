import type {
  CanvasVersionRecord,
  CanvasVersionRepository,
} from '../../application/canvas-unit-of-work.port.js';
import type { Prisma } from './generated/client.js';
import { documentToJson, toCanvasVersionRecord } from './prisma-canvas-mappers.js';

export class PrismaCanvasVersionRepository implements CanvasVersionRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  countByCanvas(canvasId: string, automatic: boolean): Promise<number> {
    return this.db.canvasVersion.count({ where: { canvasId, automatic } });
  }

  async deleteOldestAutomatic(canvasId: string): Promise<void> {
    const oldest = await this.db.canvasVersion.findFirst({
      where: { canvasId, automatic: true },
      orderBy: { number: 'asc' },
      select: { id: true },
    });
    if (oldest !== null) await this.db.canvasVersion.delete({ where: { id: oldest.id } });
  }

  async lastNumber(canvasId: string): Promise<number> {
    const { _max } = await this.db.canvasVersion.aggregate({
      where: { canvasId },
      _max: { number: true },
    });
    return _max.number ?? 0;
  }

  async findById(canvasId: string, versionId: string): Promise<CanvasVersionRecord | null> {
    const row = await this.db.canvasVersion.findFirst({ where: { id: versionId, canvasId } });
    return row === null ? null : toCanvasVersionRecord(row);
  }

  async insert(version: CanvasVersionRecord): Promise<void> {
    await this.db.canvasVersion.create({
      data: {
        id: version.id,
        canvasId: version.canvasId,
        number: version.number,
        label: version.label,
        revision: version.revision,
        document: documentToJson(version.document),
        automatic: version.automatic,
        createdBy: version.createdBy,
        createdAt: version.createdAt,
      },
    });
  }
}
