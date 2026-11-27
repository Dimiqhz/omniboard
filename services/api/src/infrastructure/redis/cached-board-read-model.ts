import { Logger } from '@nestjs/common';
import {
  type BoardView,
  boardViewSchema,
  type Card,
  type CardEventsPage,
} from '@omniboard/contracts';
import type { BoardReadModel } from '../../application/board-read-model.port.js';
import type { BoardCacheClient } from './board-cache-client.js';
import {
  BOARD_VIEW_TTL_SECONDS,
  boardGenerationKey,
  boardViewKey,
  isGeneration,
} from './board-cache-keys.js';

const INITIAL_GENERATION = '0';

/**
 * Caches board reads only, keyed by a board generation that change events increment; stale entries
 * expire by TTL. Redis is optional: any Redis error falls back to the source.
 */
export class CachedBoardReadModel implements BoardReadModel {
  private readonly logger = new Logger(CachedBoardReadModel.name);

  constructor(
    private readonly cache: BoardCacheClient,
    private readonly source: BoardReadModel,
  ) {}

  async getBoard(boardId: string): Promise<BoardView | null> {
    const generationKey = boardGenerationKey(boardId);
    if (generationKey === null) return this.source.getBoard(boardId);
    const generation = await this.readGeneration(generationKey);
    const viewKey = generation === null ? null : boardViewKey(boardId, generation);
    if (viewKey === null) return this.source.getBoard(boardId);

    const cached = await this.readCached(viewKey);
    if (cached !== null) return cached;

    const view = await this.source.getBoard(boardId);
    if (view !== null) await this.store(viewKey, view);
    return view;
  }

  getCard(boardId: string, cardId: string): Promise<Card | null> {
    return this.source.getCard(boardId, cardId);
  }

  getCardHistory(
    boardId: string,
    cardId: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<CardEventsPage | null> {
    return this.source.getCardHistory(boardId, cardId, cursor, limit);
  }

  /**
   * Returns `null` when the cache is unavailable or the generation is corrupt, so the source is
   * read.
   */
  private async readGeneration(generationKey: string): Promise<string | null> {
    try {
      const value = await this.cache.get(generationKey);
      if (value === null) return INITIAL_GENERATION;
      return isGeneration(value) ? value : null;
    } catch (error) {
      this.logFailure('generation_read', error);
      return null;
    }
  }

  /** Validates the Redis value against the schema; an invalid value counts as a miss. */
  private async readCached(viewKey: string): Promise<BoardView | null> {
    let raw: string | null;
    try {
      raw = await this.cache.get(viewKey);
    } catch (error) {
      this.logFailure('view_read', error);
      return null;
    }
    if (raw === null) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    const result = boardViewSchema.safeParse(parsed);
    return result.success ? result.data : null;
  }

  private async store(viewKey: string, view: BoardView): Promise<void> {
    try {
      await this.cache.set(viewKey, JSON.stringify(view), 'EX', BOARD_VIEW_TTL_SECONDS);
    } catch (error) {
      this.logFailure('view_write', error);
    }
  }

  /**
   * Logs only the error class, because the message may contain the Redis address and credentials.
   */
  private logFailure(operation: string, error: unknown): void {
    this.logger.warn({
      event: 'board_cache_unavailable',
      operation,
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
    });
  }
}
