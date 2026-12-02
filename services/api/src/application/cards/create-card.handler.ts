import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Card as CardDto } from '@omniboard/contracts';
import { Card } from '../../domain/card/card.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { ASSIGNEE_MEMBERSHIP, type AssigneeMembership } from './assignee-membership.port.js';
import { assertAssigneeAllowed } from './assert-assignee-allowed.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toCardDto } from './card-dto.js';
import { rankForCardPlacement } from './card-position.js';
import { CreateCardCommand } from './create-card.command.js';

/**
 * Locks the board and then the column before any read, serializing with board archiving and keeping
 * card counts accurate.
 */
@CommandHandler(CreateCardCommand)
export class CreateCardHandler implements ICommandHandler<CreateCardCommand, CardDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
    @Inject(ASSIGNEE_MEMBERSHIP) private readonly assignees: AssigneeMembership,
  ) {}

  async execute(command: CreateCardCommand): Promise<CardDto> {
    const { boardId, request, actorId } = command;
    await assertAssigneeAllowed(this.assignees, boardId, request.assigneeId);
    const { card, events } = await this.unitOfWork.run(
      async ({ boards, columns, cards, cardEvents }) => {
        if ((await boards.findByIdForUpdate(boardId)) === null) {
          throw new NotFoundError('Board does not exist.');
        }
        await columns.lockForUpdate([request.columnId]);
        const column = await columns.findById(boardId, request.columnId);
        if (column === null) throw new NotFoundError('Column does not exist.');
        const now = this.clock.now();
        const created = Card.create(
          {
            id: this.ids.next(),
            title: request.title,
            description: request.description,
            assigneeId: request.assigneeId ?? null,
            labels: request.labels ?? [],
            rank: await rankForCardPlacement(cards, column.id, request),
            now,
          },
          {
            column,
            cardsInColumn: await cards.countInColumn(column.id),
            cardsInBoard: await cards.countInBoard(boardId),
          },
        );
        const stored = await cards.insert(created.card);
        await cardEvents.append({
          id: this.ids.next(),
          cardId: stored.id,
          boardId,
          type: 'created',
          fromColumnId: null,
          toColumnId: column.id,
          actorId,
          changedFields: [],
          occurredAt: now,
        });
        return { card: stored, events: created.events };
      },
    );
    this.eventBus.publishAll([...events]);
    return toCardDto(card);
  }
}
