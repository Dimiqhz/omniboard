import { Inject } from '@nestjs/common';
import { CommandHandler, EventBus, type ICommandHandler, type IEventBus } from '@nestjs/cqrs';
import type { CanvasView } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { CANVAS_UNIT_OF_WORK, type CanvasUnitOfWork } from '../canvas-unit-of-work.port.js';
import { CLOCK, type Clock } from '../clock.port.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import { toCanvasViewDto } from './canvas-dto.js';
import { snapshotCanvas } from './canvas-snapshot.js';
import { RestoreCanvasVersionCommand } from './restore-canvas-version.command.js';

@CommandHandler(RestoreCanvasVersionCommand)
export class RestoreCanvasVersionHandler implements ICommandHandler<
  RestoreCanvasVersionCommand,
  CanvasView
> {
  constructor(
    @Inject(CANVAS_UNIT_OF_WORK) private readonly unitOfWork: CanvasUnitOfWork,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventBus) private readonly eventBus: IEventBus,
  ) {}

  async execute(command: RestoreCanvasVersionCommand): Promise<CanvasView> {
    const { canvasId, versionId, actorId } = command;
    const { canvas, events } = await this.unitOfWork.run(async ({ canvases, versions }) => {
      const current = await canvases.findByIdForUpdate(canvasId);
      if (current === null) throw new NotFoundError('Canvas does not exist.');
      const version = await versions.findById(canvasId, versionId);
      if (version === null) throw new NotFoundError('Version does not exist.');
      const now = this.clock.now();
      await snapshotCanvas(versions, current, {
        id: this.ids.next(),
        label: `До отката к версии ${String(version.number)}`,
        automatic: true,
        actorId,
        now,
      });
      const restored = current.replaceDocument(version.document, now);
      await canvases.update(restored.canvas, current.revision);
      return restored;
    }, canvasId);
    this.eventBus.publishAll([...events]);
    return toCanvasViewDto(canvas);
  }
}
