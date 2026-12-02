import type { CanvasRepository } from '../../application/canvas-unit-of-work.port.js';
import type { Canvas } from '../../domain/canvas/canvas.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import type { Prisma } from './generated/client.js';
import { documentToJson, toCanvas } from './prisma-canvas-mappers.js';

export class PrismaCanvasRepository implements CanvasRepository {
  constructor(private readonly db: Prisma.TransactionClient) {}

  async projectExists(projectId: string): Promise<boolean> {
    return (await this.db.project.count({ where: { id: projectId } })) > 0;
  }

  countByProject(projectId: string): Promise<number> {
    return this.db.canvas.count({ where: { projectId } });
  }

  async findByIdForUpdate(canvasId: string): Promise<Canvas | null> {
    await this.db.$queryRaw`SELECT id FROM canvases WHERE id = ${canvasId}::uuid FOR UPDATE`;
    const row = await this.db.canvas.findUnique({ where: { id: canvasId } });
    return row === null ? null : toCanvas(row);
  }

  async insert(canvas: Canvas): Promise<void> {
    await this.db.canvas.create({
      data: {
        id: canvas.id,
        projectId: canvas.projectId,
        name: canvas.name,
        revision: canvas.revision,
        document: documentToJson(canvas.document()),
        createdAt: canvas.createdAt,
        updatedAt: canvas.updatedAt,
      },
    });
  }

  async update(canvas: Canvas, expectedRevision: number): Promise<void> {
    const { count } = await this.db.canvas.updateMany({
      where: { id: canvas.id, revision: expectedRevision },
      data: {
        name: canvas.name,
        revision: canvas.revision,
        document: documentToJson(canvas.document()),
        updatedAt: canvas.updatedAt,
      },
    });
    if (count === 0) throw new VersionConflictError('The canvas changed since it was read.');
  }
}
