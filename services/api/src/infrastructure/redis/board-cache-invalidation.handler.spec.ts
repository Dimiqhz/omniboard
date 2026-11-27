import { describe, expect, it } from 'vitest';
import { CardMoved } from '../../domain/card/card-moved.event.js';
import { ColumnDeleted } from '../../domain/column/column-deleted.event.js';
import type { BoardCacheClient } from './board-cache-client.js';
import { BoardCacheInvalidationHandler } from './board-cache-invalidation.handler.js';

const BOARD_ID = '0e6b3a91-4d27-4c58-9f10-8a5c2d7e3b46';
const GENERATION_KEY = `board:${BOARD_ID}:gen`;

class FakeCache implements BoardCacheClient {
  readonly values = new Map<string, string>();
  failWith: Error | undefined;

  get(key: string): Promise<string | null> {
    return Promise.resolve(this.values.get(key) ?? null);
  }

  set(key: string, value: string): Promise<unknown> {
    this.values.set(key, value);
    return Promise.resolve('OK');
  }

  incr(key: string): Promise<number> {
    if (this.failWith !== undefined) return Promise.reject(this.failWith);
    const next = Number(this.values.get(key) ?? '0') + 1;
    this.values.set(key, String(next));
    return Promise.resolve(next);
  }
}

class ConnectionClosedError extends Error {}

describe('BoardCacheInvalidationHandler', () => {
  it('increments the board generation', async () => {
    const cache = new FakeCache();
    const handler = new BoardCacheInvalidationHandler(cache);

    await handler.handle(new CardMoved(BOARD_ID, 'card', 'from', 'to'));
    await handler.handle(new ColumnDeleted(BOARD_ID, 'column'));

    expect(cache.values.get(GENERATION_KEY)).toBe('2');
  });

  it('does not throw when Redis fails: the command that raised the event must not fail', async () => {
    const cache = new FakeCache();
    cache.failWith = new ConnectionClosedError('Connection is closed.');
    const handler = new BoardCacheInvalidationHandler(cache);

    await expect(handler.handle(new CardMoved(BOARD_ID, 'card', 'from', 'to'))).resolves.toBe(
      undefined,
    );
  });

  it('ignores an event whose board id is not a uuid', async () => {
    const cache = new FakeCache();
    const handler = new BoardCacheInvalidationHandler(cache);

    await handler.handle(new ColumnDeleted('board:*', 'column'));

    expect(cache.values.size).toBe(0);
  });
});
