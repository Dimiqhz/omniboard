import type { CanvasesPage, CanvasVersionsPage, CanvasView } from '@omniboard/contracts';

/**
 * Client-facing reads that return contract DTOs, never domain entities; `null` means not found in
 * this scope. The caller bounds `limit` to at most `CANVAS_PAGE_MAX_LIMIT`.
 */
export interface CanvasReadModel {
  getCanvas(canvasId: string): Promise<CanvasView | null>;

  listCanvases(
    projectId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CanvasesPage | null>;

  listVersions(
    canvasId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CanvasVersionsPage | null>;
}

export const CANVAS_READ_MODEL = Symbol('CANVAS_READ_MODEL');
