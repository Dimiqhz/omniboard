import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { DeleteCardCommand } from './delete-card.command.js';

/** Soft delete: the card is archived and its `card_events` rows are kept for analytics. */
@CommandHandler(DeleteCardCommand)
export class DeleteCardHandler implements ICommandHandler<DeleteCardCommand, void> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: DeleteCardCommand): Promise<void> {
    const { boardId, cardId } = command;
    const events = await this.unitOfWork.run(async ({ cards }) => {
      const card = await cards.findById(boardId, cardId);
      if (card === null) throw new NotFoundError('Card does not exist.');
      await cards.archive(boardId, cardId, this.clock.now());
      return card.delete().events;
    });
    this.eventBus.publishAll([...events]);
  }
}
