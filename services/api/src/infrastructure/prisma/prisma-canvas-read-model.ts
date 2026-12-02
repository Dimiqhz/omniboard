import { Inject, Injectable } from '@nestjs/common';
import type {
  Canvas as CanvasDto,
  CanvasesPage,
  CanvasVersion as CanvasVersionDto,
  CanvasVersionsPage,
  CanvasView,
} from '@omniboard/contracts';
import type { CanvasReadModel } from '../../application/canvas-read-model.port.js';
import { toCanvasViewDto } from '../../application/canvases/canvas-dto.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import type {
  Canvas as CanvasRow,
  CanvasVersion as CanvasVersionRow,
  PrismaClient,
} from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { toCanvas } from './prisma-canvas-mappers.js';

const CURSOR_SEPARATOR = '|';
const CANVAS_CURSOR_PATTERN =
  /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z)\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const VERSION_CURSOR_PATTERN = /^[1-9]\d{0,8}$/;

interface CanvasPosition {
  readonly createdAt: Date;
  readonly id: string;
}

function encodeCursor(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): string {
  return Buffer.from(cursor, 'base64url').toString('utf8');
}

function malformedCursor(): InvalidPositionError {
  return new InvalidPositionError('Page cursor is malformed.');
}

function decodeCanvasCursor(cursor: string): CanvasPosition {
  const [, createdAt, id] = CANVAS_CURSOR_PATTERN.exec(decodeCursor(cursor)) ?? [];
  if (createdAt === undefined || id === undefined) throw malformedCursor();
  return { createdAt: new Date(createdAt), id };
}

function decodeVersionCursor(cursor: string): number {
  const text = decodeCursor(cursor);
  if (!VERSION_CURSOR_PATTERN.test(text)) throw malformedCursor();
  return Number(text);
}

type CanvasListRow = Omit<CanvasRow, 'document'>;
type VersionListRow = Omit<CanvasVersionRow, 'document'>;

function toListedCanvasDto(row: CanvasListRow): CanvasDto {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toVersionDto(row: VersionListRow): CanvasVersionDto {
  return {
    id: row.id,
    canvasId: row.canvasId,
    number: row.number,
    label: row.label,
    revision: row.revision,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}

@Injectable()
export class PrismaCanvasReadModel implements CanvasReadModel {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async getCanvas(canvasId: string): Promise<CanvasView | null> {
    const row = await this.client.canvas.findUnique({ where: { id: canvasId } });
    return row === null ? null : toCanvasViewDto(toCanvas(row));
  }

  async listCanvases(
    projectId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CanvasesPage | null> {
    const project = await this.client.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (project === null) return null;
    const after = cursor === undefined ? undefined : decodeCanvasCursor(cursor);
    const rows = await this.client.canvas.findMany({
      where: {
        projectId,
        ...(after === undefined
          ? {}
          : {
              OR: [
                { createdAt: { gt: after.createdAt } },
                { createdAt: after.createdAt, id: { gt: after.id } },
              ],
            }),
      },
      omit: { document: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(toListedCanvasDto),
      nextCursor:
        rows.length > limit && last !== undefined
          ? encodeCursor(`${last.createdAt.toISOString()}${CURSOR_SEPARATOR}${last.id}`)
          : null,
    };
  }

  async listVersions(
    canvasId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CanvasVersionsPage | null> {
    const canvas = await this.client.canvas.findUnique({
      where: { id: canvasId },
      select: { id: true },
    });
    if (canvas === null) return null;
    const before = cursor === undefined ? undefined : decodeVersionCursor(cursor);
    const rows = await this.client.canvasVersion.findMany({
      where: { canvasId, ...(before === undefined ? {} : { number: { lt: before } }) },
      omit: { document: true },
      orderBy: { number: 'desc' },
      take: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map(toVersionDto),
      nextCursor:
        rows.length > limit && last !== undefined ? encodeCursor(String(last.number)) : null,
    };
  }
}
