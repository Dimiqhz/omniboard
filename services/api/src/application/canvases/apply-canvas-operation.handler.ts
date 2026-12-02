import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { CanvasChangeset } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_UNIT_OF_WORK, type CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ApplyCanvasOperationCommand } from './apply-canvas-operation.command.js';
import { toCanvasChangesetDto } from './canvas-dto.js';

@CommandHandler(ApplyCanvasOperationCommand)
export class ApplyCanvasOperationHandler implements ICommandHandler<
  ApplyCanvasOperationCommand,
  CanvasChangeset
> {
  constructor(
    @Inject(CANVAS_UNIT_OF_WORK) private readonly unitOfWork: CanvasUnitOfWork,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: ApplyCanvasOperationCommand): Promise<CanvasChangeset> {
    const { canvasId, operation, actorId } = command;
    const { changeset, events } = await this.unitOfWork.run(async ({ canvases }) => {
      const current = await canvases.findByIdForUpdate(canvasId);
      if (current === null) throw new NotFoundError('Canvas does not exist.');
      const applied = current.apply(operation, actorId, this.clock.now());
      await canvases.update(applied.canvas, current.revision);
      return applied;
    }, canvasId);
    this.eventBus.publishAll([...events]);
    return toCanvasChangesetDto(changeset);
  }
}
