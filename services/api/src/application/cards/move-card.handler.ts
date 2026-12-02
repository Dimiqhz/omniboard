import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Card as CardDto } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toCardDto } from './card-dto.js';
import { rankForCardPlacement } from './card-position.js';
import { MoveCardCommand } from './move-card.command.js';

/**
 * The card is read once to determine which locks to take and again under them, so the move uses the
 * locked state.
 */
@CommandHandler(MoveCardCommand)
export class MoveCardHandler implements ICommandHandler<MoveCardCommand, CardDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: MoveCardCommand): Promise<CardDto> {
    const { boardId, cardId, request, actorId } = command;
    const { card, events } = await this.unitOfWork.run(async ({ columns, cards, cardEvents }) => {
      const located = await cards.findById(boardId, cardId);
      if (located === null) throw new NotFoundError('Card does not exist.');
      await columns.lockForUpdate([located.columnId, request.toColumnId]);
      const current = await cards.findById(boardId, cardId);
      if (current === null) throw new NotFoundError('Card does not exist.');
      if (current.columnId !== located.columnId) {
        throw new VersionConflictError('Card was moved to another column by someone else.');
      }
      if (current.version !== request.expectedVersion) {
        throw new VersionConflictError(
          `Card is at version ${String(current.version)}, expected ${String(request.expectedVersion)}.`,
        );
      }
      const target = await columns.findById(boardId, request.toColumnId);
      if (target === null) throw new NotFoundError('Target column does not exist.');

      const rank = await rankForCardPlacement(cards, target.id, request, cardId);
      const now = this.clock.now();
      const moved = current.move(
        { column: target, cardsInColumn: await cards.countInColumn(target.id) },
        rank,
        request.expectedVersion,
        now,
      );
      await cards.update(moved.card, request.expectedVersion);
      await cardEvents.append({
        id: this.ids.next(),
        cardId,
        boardId,
        type: 'moved',
        fromColumnId: current.columnId,
        toColumnId: target.id,
        actorId,
        changedFields: [],
        occurredAt: now,
      });
      return moved;
    });
    this.eventBus.publishAll([...events]);
    return toCardDto(card);
  }
}
