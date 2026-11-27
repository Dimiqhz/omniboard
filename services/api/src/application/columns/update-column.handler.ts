import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Column as ColumnDto } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toColumnDto } from './column-dto.js';
import { hasPlacement, rankForPlacement } from './column-position.js';
import { UpdateColumnCommand } from './update-column.command.js';

@CommandHandler(UpdateColumnCommand)
export class UpdateColumnHandler implements ICommandHandler<UpdateColumnCommand, ColumnDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: UpdateColumnCommand): Promise<ColumnDto> {
    const { boardId, columnId, changes } = command;
    const { column, events } = await this.unitOfWork.run(async ({ boards, columns }) => {
      if ((await boards.findByIdForUpdate(boardId)) === null) {
        throw new NotFoundError('Board does not exist.');
      }
      const current = await columns.findById(boardId, columnId);
      if (current === null) throw new NotFoundError('Column does not exist.');
      const rank = hasPlacement(changes)
        ? rankForPlacement(
            (await columns.listByBoard(boardId)).filter((other) => other.id !== columnId),
            changes,
          )
        : undefined;
      const updated = current.update({ name: changes.name, wipLimit: changes.wipLimit, rank });
      if (updated.events.length > 0) await columns.update(updated.column);
      return updated;
    });
    this.eventBus.publishAll([...events]);
    return toColumnDto(column);
  }
}
