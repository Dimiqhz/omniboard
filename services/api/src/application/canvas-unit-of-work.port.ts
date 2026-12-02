import type { Canvas, CanvasDocument } from '../domain/canvas/canvas.js';

export interface CanvasRepository {
  projectExists(projectId: string): Promise<boolean>;

  countByProject(projectId: string): Promise<number>;

  findByIdForUpdate(canvasId: string): Promise<Canvas | null>;

  insert(canvas: Canvas): Promise<void>;

  update(canvas: Canvas, expectedRevision: number): Promise<void>;
}

/** A snapshot of a whole document; lists never include the document itself. */
export interface CanvasVersionRecord {
  readonly id: string;
  readonly canvasId: string;
  readonly number: number;
  readonly label: string;
  readonly revision: number;
  readonly document: CanvasDocument;
  readonly automatic: boolean;
  readonly createdBy: string | null;
  readonly createdAt: Date;
}

export interface CanvasVersionRepository {
  countByCanvas(canvasId: string, automatic: boolean): Promise<number>;

  deleteOldestAutomatic(canvasId: string): Promise<void>;

  lastNumber(canvasId: string): Promise<number>;

  findById(canvasId: string, versionId: string): Promise<CanvasVersionRecord | null>;

  insert(version: CanvasVersionRecord): Promise<void>;
}

export interface CanvasRepositories {
  readonly canvases: CanvasRepository;
  readonly versions: CanvasVersionRepository;
}

export interface CanvasUnitOfWork {
  run<T>(work: (repositories: CanvasRepositories) => Promise<T>, queueKey?: string): Promise<T>;
}

export const CANVAS_UNIT_OF_WORK = Symbol('CANVAS_UNIT_OF_WORK');
