import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { Canvas as CanvasDto } from '@omniboard/contracts';
import { Canvas } from '../../domain/canvas/canvas.js';
import { MAX_PROJECT_CANVASES } from '../../domain/canvas/canvas-limits.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_UNIT_OF_WORK, type CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { toCanvasDto } from './canvas-dto.js';
import { CreateCanvasCommand } from './create-canvas.command.js';

@CommandHandler(CreateCanvasCommand)
export class CreateCanvasHandler implements ICommandHandler<CreateCanvasCommand, CanvasDto> {
  constructor(
    @Inject(CANVAS_UNIT_OF_WORK) private readonly unitOfWork: CanvasUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(command: CreateCanvasCommand): Promise<CanvasDto> {
    const canvas = await this.unitOfWork.run(async ({ canvases }) => {
      if (!(await canvases.projectExists(command.projectId))) {
        throw new NotFoundError('Project does not exist.');
      }
      if ((await canvases.countByProject(command.projectId)) >= MAX_PROJECT_CANVASES) {
        throw new LimitExceededError(
          `A project holds at most ${String(MAX_PROJECT_CANVASES)} canvases.`,
        );
      }
      const created = Canvas.create({
        id: this.ids.next(),
        projectId: command.projectId,
        name: command.request.name,
        now: this.clock.now(),
      });
      await canvases.insert(created);
      return created;
    });
    return toCanvasDto(canvas);
  }
}
