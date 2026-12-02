import type { Canvas } from '../../domain/canvas/canvas.js';
import type { CanvasVersionRecord } from '../canvas-unit-of-work.port.js';

/** Grants the canvas lock to one transaction at a time, in request order. */
export class CanvasLocks {
  private readonly tails = new Map<string, Promise<void>>();

  async acquire(canvasId: string): Promise<() => void> {
    const previous = this.tails.get(canvasId) ?? Promise.resolve();
    let release = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.tails.set(
      canvasId,
      previous.then(() => held),
    );
    await previous;
    return release;
  }
}

/** Data behind the in-memory canvas fakes. */
export class InMemoryCanvasStore {
  projectIds = new Set<string>();
  canvases = new Map<string, Canvas>();
  versions: CanvasVersionRecord[] = [];
  readonly locks = new CanvasLocks();
  lockedCanvasIds: string[] = [];
  onLocked: ((canvasId: string) => Promise<void>) | undefined;
}
