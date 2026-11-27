import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Column as ColumnDto } from '@omniboard/contracts';
import { Column } from '../../domain/column/column.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toColumnDto } from './column-dto.js';
import { rankForPlacement } from './column-position.js';
import { CreateColumnCommand } from './create-column.command.js';

@CommandHandler(CreateColumnCommand)
export class CreateColumnHandler implements ICommandHandler<CreateColumnCommand, ColumnDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: CreateColumnCommand): Promise<ColumnDto> {
    const { column, events } = await this.unitOfWork.run(async ({ boards, columns }) => {
      if ((await boards.findByIdForUpdate(command.boardId)) === null) {
        throw new NotFoundError('Board does not exist.');
      }
      const existing = await columns.listByBoard(command.boardId);
      const created = Column.create({
        id: this.ids.next(),
        boardId: command.boardId,
        name: command.name,
        wipLimit: command.wipLimit,
        rank: rankForPlacement(existing, { afterColumnId: command.afterColumnId }),
        columnsInBoard: existing.length,
      });
      await columns.insert(created.column);
      return created;
    });
    this.eventBus.publishAll([...events]);
    return toColumnDto(column);
  }
}
