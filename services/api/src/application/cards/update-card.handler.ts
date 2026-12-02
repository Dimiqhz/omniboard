import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Card as CardDto } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { ASSIGNEE_MEMBERSHIP, type AssigneeMembership } from './assignee-membership.port.js';
import { assertAssigneeAllowed } from './assert-assignee-allowed.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toCardDto } from './card-dto.js';
import { UpdateCardCommand } from './update-card.command.js';

@CommandHandler(UpdateCardCommand)
export class UpdateCardHandler implements ICommandHandler<UpdateCardCommand, CardDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
    @Inject(ASSIGNEE_MEMBERSHIP) private readonly assignees: AssigneeMembership,
  ) {}

  async execute(command: UpdateCardCommand): Promise<CardDto> {
    const { boardId, cardId, request, actorId } = command;
    await assertAssigneeAllowed(this.assignees, boardId, request.assigneeId);
    const { card, events } = await this.unitOfWork.run(async ({ cards, cardEvents }) => {
      const current = await cards.findById(boardId, cardId);
      if (current === null) throw new NotFoundError('Card does not exist.');
      const now = this.clock.now();
      const updated = current.update(
        {
          title: request.title,
          description: request.description,
          assigneeId: request.assigneeId,
          labels: request.labels,
        },
        request.expectedVersion,
        now,
      );
      const [event] = updated.events;
      if (event !== undefined) {
        await cards.update(updated.card, request.expectedVersion);
        await cardEvents.append({
          id: this.ids.next(),
          cardId,
          boardId,
          type: 'updated',
          fromColumnId: null,
          toColumnId: null,
          actorId,
          changedFields: event.changedFields,
          occurredAt: now,
        });
      }
      return updated;
    });
    this.eventBus.publishAll([...events]);
    return toCardDto(card);
  }
}
