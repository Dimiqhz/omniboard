import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { DeleteColumnCommand } from './delete-column.command.js';

@CommandHandler(DeleteColumnCommand)
export class DeleteColumnHandler implements ICommandHandler<DeleteColumnCommand, void> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: DeleteColumnCommand): Promise<void> {
    const { boardId, columnId } = command;
    const events = await this.unitOfWork.run(async ({ boards, columns, cards }) => {
      if ((await boards.findByIdForUpdate(boardId)) === null) {
        throw new NotFoundError('Board does not exist.');
      }
      await columns.lockForUpdate([columnId]);
      const column = await columns.findById(boardId, columnId);
      if (column === null) throw new NotFoundError('Column does not exist.');
      const deleted = column.delete(await cards.countInColumn(columnId));
      await columns.archive(boardId, columnId, this.clock.now());
      return deleted.events;
    });
    this.eventBus.publishAll([...events]);
  }
}
