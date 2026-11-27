import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { DeleteBoardCommand } from './delete-board.command.js';

@CommandHandler(DeleteBoardCommand)
export class DeleteBoardHandler implements ICommandHandler<DeleteBoardCommand, void> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: DeleteBoardCommand): Promise<void> {
    const events = await this.unitOfWork.run(async ({ boards }) => {
      const board = await boards.findByIdForUpdate(command.boardId);
      if (board === null) throw new NotFoundError('Board does not exist.');
      await boards.archive(board.id, this.clock.now());
      return board.delete().events;
    });
    this.eventBus.publishAll([...events]);
  }
}
