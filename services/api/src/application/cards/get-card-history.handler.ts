import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import {
  CARD_HISTORY_DEFAULT_LIMIT,
  CARD_HISTORY_MAX_LIMIT,
  type CardEventsPage,
} from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { BOARD_READ_MODEL, type BoardReadModel } from '../board-read-model.port.js';
import { GetCardHistoryQuery } from './get-card-history.query.js';

/** Bounds the limit as the read-model port requires; the boundary schema validates it first. */
function boundedLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isInteger(limit) || limit < 1) {
    return CARD_HISTORY_DEFAULT_LIMIT;
  }
  return Math.min(limit, CARD_HISTORY_MAX_LIMIT);
}

@QueryHandler(GetCardHistoryQuery)
export class GetCardHistoryHandler implements IQueryHandler<GetCardHistoryQuery, CardEventsPage> {
  constructor(@Inject(BOARD_READ_MODEL) private readonly readModel: BoardReadModel) {}

  async execute(query: GetCardHistoryQuery): Promise<CardEventsPage> {
    const page = await this.readModel.getCardHistory(
      query.boardId,
      query.cardId,
      query.cursor,
      boundedLimit(query.limit),
    );
    if (page === null) throw new NotFoundError('Card does not exist.');
    return page;
  }
}
