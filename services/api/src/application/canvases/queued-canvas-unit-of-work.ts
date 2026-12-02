import type { CanvasRepositories, CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';

/**
 * Queues runs on the same canvas within this process so they do not occupy pooled connections while
 * waiting. The row lock still orders runs across instances.
 */
export class QueuedCanvasUnitOfWork implements CanvasUnitOfWork {
  private readonly tails = new Map<string, Promise<void>>();

  constructor(private readonly inner: CanvasUnitOfWork) {}

  run<T>(work: (repositories: CanvasRepositories) => Promise<T>, queueKey?: string): Promise<T> {
    if (queueKey === undefined) return this.inner.run(work);
    const earlier = this.tails.get(queueKey) ?? Promise.resolve();
    const result = earlier.then(() => this.inner.run(work, queueKey));
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(queueKey, tail);
    void tail.then(() => {
      if (this.tails.get(queueKey) === tail) this.tails.delete(queueKey);
    });
    return result;
  }
}
