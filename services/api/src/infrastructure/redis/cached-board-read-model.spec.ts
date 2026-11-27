import type { BoardView, Card, CardEventsPage } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import type { BoardReadModel } from '../../application/board-read-model.port.js';
import type { BoardCacheClient } from './board-cache-client.js';
import { BOARD_VIEW_TTL_SECONDS } from './board-cache-keys.js';
import { CachedBoardReadModel } from './cached-board-read-model.js';

const BOARD_ID = '0e6b3a91-4d27-4c58-9f10-8a5c2d7e3b46';
const COLUMN_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const TIMESTAMP = '2026-11-26T10:15:30.000Z';
const GENERATION_KEY = `board:${BOARD_ID}:gen`;
const VIEW_KEY_AT_ZERO = `board:${BOARD_ID}:g0`;

function boardView(name: string): BoardView {
  return {
    board: {
      id: BOARD_ID,
      projectId: '7c1d5e83-6a29-4b40-8e72-1f9a3c0d5b68',
      name,
      createdAt: TIMESTAMP,
      updatedAt: TIMESTAMP,
    },
    columns: [{ id: COLUMN_ID, boardId: BOARD_ID, name: 'В работе', wipLimit: 3, rank: 'a0' }],
    cards: [],
  };
}

class FakeCache implements BoardCacheClient {
  readonly values = new Map<string, string>();
  readonly writes: { key: string; seconds: number }[] = [];
  failWith: Error | undefined;

  get(key: string): Promise<string | null> {
    if (this.failWith !== undefined) return Promise.reject(this.failWith);
    return Promise.resolve(this.values.get(key) ?? null);
  }

  set(key: string, value: string, _mode: 'EX', seconds: number): Promise<unknown> {
    if (this.failWith !== undefined) return Promise.reject(this.failWith);
    this.values.set(key, value);
    this.writes.push({ key, seconds });
    return Promise.resolve('OK');
  }

  incr(key: string): Promise<number> {
    const next = Number(this.values.get(key) ?? '0') + 1;
    this.values.set(key, String(next));
    return Promise.resolve(next);
  }
}

class CommandTimeoutError extends Error {}

class FakeSource implements BoardReadModel {
  reads = 0;
  constructor(public view: BoardView | null) {}

  getBoard(): Promise<BoardView | null> {
    this.reads += 1;
    return Promise.resolve(this.view);
  }

  getCard(): Promise<Card | null> {
    return Promise.resolve(null);
  }

  getCardHistory(): Promise<CardEventsPage | null> {
    return Promise.resolve({ items: [], nextCursor: null });
  }
}

function setup(view: BoardView | null = boardView('Спринт 12')) {
  const cache = new FakeCache();
  const source = new FakeSource(view);
  return { cache, source, model: new CachedBoardReadModel(cache, source) };
}

describe('CachedBoardReadModel.getBoard', () => {
  it('reads the source on a miss and stores the view under the current generation with a TTL', async () => {
    const { cache, source, model } = setup();

    const view = await model.getBoard(BOARD_ID);

    expect(view).toEqual(boardView('Спринт 12'));
    expect(source.reads).toBe(1);
    expect(cache.writes).toEqual([{ key: VIEW_KEY_AT_ZERO, seconds: BOARD_VIEW_TTL_SECONDS }]);
  });

  it('serves the second read from the cache without touching the source', async () => {
    const { source, model } = setup();
    await model.getBoard(BOARD_ID);

    const view = await model.getBoard(BOARD_ID);

    expect(view).toEqual(boardView('Спринт 12'));
    expect(source.reads).toBe(1);
  });

  it('misses after the generation moves on and caches the fresh state under the new key', async () => {
    const { cache, source, model } = setup();
    await model.getBoard(BOARD_ID);
    await cache.incr(GENERATION_KEY);
    source.view = boardView('Спринт 13');

    const view = await model.getBoard(BOARD_ID);

    expect(view?.board.name).toBe('Спринт 13');
    expect(source.reads).toBe(2);
    expect(cache.values.has(`board:${BOARD_ID}:g1`)).toBe(true);
  });

  it('does not serve a leftover entry of an older generation when the generation key is absent', async () => {
    const { cache, source, model } = setup();
    cache.values.set(`board:${BOARD_ID}:g1`, JSON.stringify(boardView('Устаревшее имя')));

    const view = await model.getBoard(BOARD_ID);

    expect(view?.board.name).toBe('Спринт 12');
    expect(source.reads).toBe(1);
  });

  it('treats a value that is not JSON as a miss', async () => {
    const { cache, source, model } = setup();
    cache.values.set(VIEW_KEY_AT_ZERO, '{not json');

    const view = await model.getBoard(BOARD_ID);

    expect(view).toEqual(boardView('Спринт 12'));
    expect(source.reads).toBe(1);
  });

  it('treats a JSON value that fails the boardView schema as a miss', async () => {
    const { cache, source, model } = setup();
    cache.values.set(VIEW_KEY_AT_ZERO, JSON.stringify({ board: { id: 'x' }, columns: [] }));

    const view = await model.getBoard(BOARD_ID);

    expect(view).toEqual(boardView('Спринт 12'));
    expect(source.reads).toBe(1);
    expect(cache.values.get(VIEW_KEY_AT_ZERO)).toBe(JSON.stringify(boardView('Спринт 12')));
  });

  it('reads the source when Redis fails and does not throw', async () => {
    const { cache, source, model } = setup();
    cache.failWith = new CommandTimeoutError('Command timed out redis://:secret@10.0.0.5');

    const view = await model.getBoard(BOARD_ID);

    expect(view).toEqual(boardView('Спринт 12'));
    expect(source.reads).toBe(1);
  });

  it('reads the source when the generation value is not a number', async () => {
    const { cache, source, model } = setup();
    cache.values.set(GENERATION_KEY, '1}:evil');

    const view = await model.getBoard(BOARD_ID);

    expect(view).toEqual(boardView('Спринт 12'));
    expect(cache.writes).toEqual([]);
    expect(source.reads).toBe(1);
  });

  it('does not use the cache for an id that is not a uuid', async () => {
    const { cache, source, model } = setup();

    await model.getBoard('abc:gen*');

    expect(source.reads).toBe(1);
    expect(cache.values.size).toBe(0);
  });

  it('does not cache a board that does not exist', async () => {
    const { cache, source, model } = setup(null);

    const view = await model.getBoard(BOARD_ID);

    expect(view).toBeNull();
    expect(source.reads).toBe(1);
    expect(cache.writes).toEqual([]);
  });
});

describe('CachedBoardReadModel other reads', () => {
  it('passes card and history reads to the source', async () => {
    const { model } = setup();

    expect(await model.getCard(BOARD_ID, COLUMN_ID)).toBeNull();
    expect(await model.getCardHistory(BOARD_ID, COLUMN_ID, undefined, 10)).toEqual({
      items: [],
      nextCursor: null,
    });
  });
});
