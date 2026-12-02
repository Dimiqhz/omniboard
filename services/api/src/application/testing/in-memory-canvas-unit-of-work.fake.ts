import type { CanvasRepositories, CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import {
  CanvasTransaction,
  createInMemoryCanvasRepositories,
} from './in-memory-canvas-repositories.fake.js';
import type { InMemoryCanvasStore } from './in-memory-canvas-store.fake.js';

/**
 * Emulates a transaction with row locks: a locked canvas stays locked until the run ends, and a
 * failed run reverts its changes.
 */
export class InMemoryCanvasUnitOfWork implements CanvasUnitOfWork {
  committedRuns = 0;

  lastQueueKey: string | undefined;

  constructor(private readonly store: InMemoryCanvasStore) {}

  async run<T>(
    work: (repositories: CanvasRepositories) => Promise<T>,
    queueKey?: string,
  ): Promise<T> {
    this.lastQueueKey = queueKey;
    const transaction = new CanvasTransaction();
    try {
      const result = await work(createInMemoryCanvasRepositories(this.store, transaction));
      this.committedRuns += 1;
      return result;
    } catch (error) {
      transaction.rollback(this.store);
      throw error;
    } finally {
      transaction.releaseAll();
    }
  }
}
