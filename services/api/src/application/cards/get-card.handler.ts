import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { Card } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { BOARD_READ_MODEL, type BoardReadModel } from '../board-read-model.port.js';
import { GetCardQuery } from './get-card.query.js';

@QueryHandler(GetCardQuery)
export class GetCardHandler implements IQueryHandler<GetCardQuery, Card> {
  constructor(@Inject(BOARD_READ_MODEL) private readonly readModel: BoardReadModel) {}

  async execute(query: GetCardQuery): Promise<Card> {
    const card = await this.readModel.getCard(query.boardId, query.cardId);
    if (card === null) throw new NotFoundError('Card does not exist.');
    return card;
  }
}
