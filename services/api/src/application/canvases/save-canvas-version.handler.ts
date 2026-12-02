import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { CanvasVersion } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_UNIT_OF_WORK, type CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { toCanvasVersionDto } from './canvas-dto.js';
import { snapshotCanvas } from './canvas-snapshot.js';
import { SaveCanvasVersionCommand } from './save-canvas-version.command.js';

@CommandHandler(SaveCanvasVersionCommand)
export class SaveCanvasVersionHandler implements ICommandHandler<
  SaveCanvasVersionCommand,
  CanvasVersion
> {
  constructor(
    @Inject(CANVAS_UNIT_OF_WORK) private readonly unitOfWork: CanvasUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(command: SaveCanvasVersionCommand): Promise<CanvasVersion> {
    const version = await this.unitOfWork.run(async ({ canvases, versions }) => {
      const canvas = await canvases.findByIdForUpdate(command.canvasId);
      if (canvas === null) throw new NotFoundError('Canvas does not exist.');
      return snapshotCanvas(versions, canvas, {
        id: this.ids.next(),
        label: command.request.label,
        automatic: false,
        actorId: command.actorId,
        now: this.clock.now(),
      });
    }, command.canvasId);
    return toCanvasVersionDto(version);
  }
}
