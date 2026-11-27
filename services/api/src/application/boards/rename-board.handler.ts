import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Board as BoardDto } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toBoardDto } from './board-dto.js';
import { RenameBoardCommand } from './rename-board.command.js';

@CommandHandler(RenameBoardCommand)
export class RenameBoardHandler implements ICommandHandler<RenameBoardCommand, BoardDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: RenameBoardCommand): Promise<BoardDto> {
    const { board, events } = await this.unitOfWork.run(async ({ boards }) => {
      const current = await boards.findById(command.boardId);
      if (current === null) throw new NotFoundError('Board does not exist.');
      const renamed = current.rename(command.name, this.clock.now());
      await boards.update(renamed.board);
      return renamed;
    });
    this.eventBus.publishAll([...events]);
    return toBoardDto(board);
  }
}
