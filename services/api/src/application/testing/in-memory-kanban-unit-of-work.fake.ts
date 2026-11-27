import type { KanbanRepositories, KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { createInMemoryRepositories } from './in-memory-kanban-repositories.fake.js';
import type { InMemoryKanbanStore } from './in-memory-kanban-store.fake.js';

/**
 * Runs work against the store and restores it if the work fails, like a rolled-back transaction.
 */
export class InMemoryKanbanUnitOfWork implements KanbanUnitOfWork {
  /** Number of `run` calls that finished without error. */
  committedRuns = 0;

  constructor(private readonly store: InMemoryKanbanStore) {}

  async run<T>(work: (repositories: KanbanRepositories) => Promise<T>): Promise<T> {
    const snapshot = this.store.snapshot();
    try {
      const result = await work(createInMemoryRepositories(this.store));
      this.committedRuns += 1;
      return result;
    } catch (error) {
      this.store.restore(snapshot);
      throw error;
    }
  }
}
