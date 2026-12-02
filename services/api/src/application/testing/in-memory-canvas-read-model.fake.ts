import type { CanvasesPage, CanvasVersionsPage, CanvasView } from '@omniboard/contracts';
import type { CanvasReadModel } from '../canvas-read-model.port.js';
import { toCanvasDto, toCanvasVersionDto, toCanvasViewDto } from '../canvases/canvas-dto.js';
import type { InMemoryCanvasStore } from './in-memory-canvas-store.fake.js';

/**
 * Reads the store written by the in-memory unit of work. A cursor is the last item id of the
 * previous page; an unknown cursor yields an empty page.
 */
export class InMemoryCanvasReadModel implements CanvasReadModel {
  constructor(private readonly store: InMemoryCanvasStore) {}

  getCanvas(canvasId: string): Promise<CanvasView | null> {
    const canvas = this.store.canvases.get(canvasId);
    return Promise.resolve(canvas === undefined ? null : toCanvasViewDto(canvas));
  }

  listCanvases(
    projectId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CanvasesPage | null> {
    if (!this.store.projectIds.has(projectId)) return Promise.resolve(null);
    const canvases = [...this.store.canvases.values()].filter(
      (canvas) => canvas.projectId === projectId,
    );
    const { items, nextCursor } = pageOf(canvases, cursor, limit);
    return Promise.resolve({ items: items.map(toCanvasDto), nextCursor });
  }

  listVersions(
    canvasId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CanvasVersionsPage | null> {
    if (!this.store.canvases.has(canvasId)) return Promise.resolve(null);
    const versions = this.store.versions
      .filter((version) => version.canvasId === canvasId)
      .sort((first, second) => second.number - first.number);
    const { items, nextCursor } = pageOf(versions, cursor, limit);
    return Promise.resolve({ items: items.map(toCanvasVersionDto), nextCursor });
  }
}

function pageOf<T extends { readonly id: string }>(
  rows: readonly T[],
  cursor: string | undefined,
  limit: number,
): { items: readonly T[]; nextCursor: string | null } {
  const start = cursor === undefined ? 0 : rows.findIndex((row) => row.id === cursor) + 1;
  const items = start === 0 && cursor !== undefined ? [] : rows.slice(start, start + limit);
  const hasMore = start + limit < rows.length && items.length > 0;
  return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
}
