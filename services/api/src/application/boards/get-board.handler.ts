import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { BoardView } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { BOARD_READ_MODEL, type BoardReadModel } from '../board-read-model.port.js';
import { GetBoardQuery } from './get-board.query.js';

@QueryHandler(GetBoardQuery)
export class GetBoardHandler implements IQueryHandler<GetBoardQuery, BoardView> {
  constructor(@Inject(BOARD_READ_MODEL) private readonly readModel: BoardReadModel) {}

  async execute(query: GetBoardQuery): Promise<BoardView> {
    const view = await this.readModel.getBoard(query.boardId);
    if (view === null) throw new NotFoundError('Board does not exist.');
    return view;
  }
}
