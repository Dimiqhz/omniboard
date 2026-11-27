import { Inject, Logger } from '@nestjs/common';
import { EventsHandler, type IEventHandler } from '@nestjs/cqrs';
import { BoardCreated } from '../../domain/board/board-created.event.js';
import { BoardDeleted } from '../../domain/board/board-deleted.event.js';
import { BoardRenamed } from '../../domain/board/board-renamed.event.js';
import { CardCreated } from '../../domain/card/card-created.event.js';
import { CardDeleted } from '../../domain/card/card-deleted.event.js';
import { CardMoved } from '../../domain/card/card-moved.event.js';
import { CardUpdated } from '../../domain/card/card-updated.event.js';
import { ColumnCreated } from '../../domain/column/column-created.event.js';
import { ColumnDeleted } from '../../domain/column/column-deleted.event.js';
import { ColumnUpdated } from '../../domain/column/column-updated.event.js';
import type { BoardCacheClient } from './board-cache-client.js';
import { boardGenerationKey } from './board-cache-keys.js';
import { REDIS_CLIENT } from './redis-client.token.js';

type BoardChangedEvent =
  | BoardCreated
  | BoardDeleted
  | BoardRenamed
  | CardCreated
  | CardDeleted
  | CardMoved
  | CardUpdated
  | ColumnCreated
  | ColumnDeleted
  | ColumnUpdated;

/** Moves a board to a new cache generation on any change to it, its columns or its cards. */
@EventsHandler(
  BoardCreated,
  BoardDeleted,
  BoardRenamed,
  CardCreated,
  CardDeleted,
  CardMoved,
  CardUpdated,
  ColumnCreated,
  ColumnDeleted,
  ColumnUpdated,
)
export class BoardCacheInvalidationHandler implements IEventHandler<BoardChangedEvent> {
  private readonly logger = new Logger(BoardCacheInvalidationHandler.name);

  constructor(@Inject(REDIS_CLIENT) private readonly cache: BoardCacheClient) {}

  async handle(event: BoardChangedEvent): Promise<void> {
    const generationKey = boardGenerationKey(event.boardId);
    if (generationKey === null) return;
    try {
      await this.cache.incr(generationKey);
    } catch (error) {
      this.logger.warn({
        event: 'board_cache_invalidation_failed',
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
    }
  }
}
