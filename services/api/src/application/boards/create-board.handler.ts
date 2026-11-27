import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { Board as BoardDto } from '@omniboard/contracts';
import { Board } from '../../domain/board/board.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { KANBAN_UNIT_OF_WORK, type KanbanUnitOfWork } from '../kanban-unit-of-work.port.js';
import { toBoardDto } from './board-dto.js';
import { CreateBoardCommand } from './create-board.command.js';

@CommandHandler(CreateBoardCommand)
export class CreateBoardHandler implements ICommandHandler<CreateBoardCommand, BoardDto> {
  constructor(
    @Inject(KANBAN_UNIT_OF_WORK) private readonly unitOfWork: KanbanUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: CreateBoardCommand): Promise<BoardDto> {
    const { board, events } = await this.unitOfWork.run(async ({ boards }) => {
      if (!(await boards.projectExists(command.projectId))) {
        throw new NotFoundError('Project does not exist.');
      }
      const created = Board.create({
        id: this.ids.next(),
        projectId: command.projectId,
        name: command.name,
        now: this.clock.now(),
      });
      await boards.insert(created.board);
      return created;
    });
    this.eventBus.publishAll([...events]);
    return toBoardDto(board);
  }
}
