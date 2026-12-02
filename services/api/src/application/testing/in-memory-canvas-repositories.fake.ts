import type { Canvas } from '../../domain/canvas/canvas.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import type {
  CanvasRepositories,
  CanvasRepository,
  CanvasVersionRecord,
  CanvasVersionRepository,
} from '../canvas-unit-of-work.port.js';
import type { InMemoryCanvasStore } from './in-memory-canvas-store.fake.js';

/** Locks held and writes made by one transaction, so a failure can undo exactly those. */
export class CanvasTransaction {
  readonly held = new Map<string, { original: Canvas; release: () => void }>();
  readonly insertedCanvasIds: string[] = [];
  readonly insertedVersionIds: string[] = [];
  readonly deletedVersions: CanvasVersionRecord[] = [];

  releaseAll(): void {
    for (const { release } of this.held.values()) release();
  }

  rollback(store: InMemoryCanvasStore): void {
    for (const [canvasId, { original }] of this.held) store.canvases.set(canvasId, original);
    for (const canvasId of this.insertedCanvasIds) store.canvases.delete(canvasId);
    store.versions = [
      ...store.versions.filter((version) => !this.insertedVersionIds.includes(version.id)),
      ...this.deletedVersions,
    ];
  }
}

class InMemoryCanvasRepository implements CanvasRepository {
  constructor(
    private readonly store: InMemoryCanvasStore,
    private readonly transaction: CanvasTransaction,
  ) {}

  projectExists(projectId: string): Promise<boolean> {
    return Promise.resolve(this.store.projectIds.has(projectId));
  }

  countByProject(projectId: string): Promise<number> {
    return Promise.resolve(
      [...this.store.canvases.values()].filter((canvas) => canvas.projectId === projectId).length,
    );
  }

  async findByIdForUpdate(canvasId: string): Promise<Canvas | null> {
    if (!this.transaction.held.has(canvasId)) {
      const release = await this.store.locks.acquire(canvasId);
      this.store.lockedCanvasIds.push(canvasId);
      const original = this.store.canvases.get(canvasId);
      this.transaction.held.set(canvasId, { original: original as Canvas, release });
      await this.store.onLocked?.(canvasId);
    }
    return this.store.canvases.get(canvasId) ?? null;
  }

  insert(canvas: Canvas): Promise<void> {
    this.store.canvases.set(canvas.id, canvas);
    this.transaction.insertedCanvasIds.push(canvas.id);
    return Promise.resolve();
  }

  update(canvas: Canvas, expectedRevision: number): Promise<void> {
    const stored = this.store.canvases.get(canvas.id);
    if (stored?.revision !== expectedRevision) {
      throw new VersionConflictError('Canvas was changed by someone else.');
    }
    this.store.canvases.set(canvas.id, canvas);
    return Promise.resolve();
  }
}

class InMemoryCanvasVersionRepository implements CanvasVersionRepository {
  constructor(
    private readonly store: InMemoryCanvasStore,
    private readonly transaction: CanvasTransaction,
  ) {}

  countByCanvas(canvasId: string, automatic: boolean): Promise<number> {
    return Promise.resolve(
      this.of(canvasId).filter((version) => version.automatic === automatic).length,
    );
  }

  deleteOldestAutomatic(canvasId: string): Promise<void> {
    const [oldest] = this.of(canvasId)
      .filter((version) => version.automatic)
      .sort((left, right) => left.number - right.number);
    if (oldest !== undefined) {
      this.store.versions = this.store.versions.filter((version) => version.id !== oldest.id);
      this.transaction.deletedVersions.push(oldest);
    }
    return Promise.resolve();
  }

  lastNumber(canvasId: string): Promise<number> {
    return Promise.resolve(Math.max(0, ...this.of(canvasId).map((version) => version.number)));
  }

  findById(canvasId: string, versionId: string): Promise<CanvasVersionRecord | null> {
    return Promise.resolve(this.of(canvasId).find((version) => version.id === versionId) ?? null);
  }

  insert(version: CanvasVersionRecord): Promise<void> {
    this.store.versions.push(version);
    this.transaction.insertedVersionIds.push(version.id);
    return Promise.resolve();
  }

  private of(canvasId: string): readonly CanvasVersionRecord[] {
    return this.store.versions.filter((version) => version.canvasId === canvasId);
  }
}

export function createInMemoryCanvasRepositories(
  store: InMemoryCanvasStore,
  transaction: CanvasTransaction,
): CanvasRepositories {
  return {
    canvases: new InMemoryCanvasRepository(store, transaction),
    versions: new InMemoryCanvasVersionRepository(store, transaction),
  };
}
